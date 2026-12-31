/* Keep the same landmarks in the overview, deep links and lesson dialogs. */
(() => {
  const board = document.querySelector('.stack-map');
  if (!board) return;
  const dialog = board.closest('dialog');
  const one = s => board.querySelector(s);
  const list = s => Array.from(board.querySelectorAll(s));
  const nodes = list('[data-node]');
  const byId = new Map(nodes.map(n => [n.dataset.node, n]));
  const edges = list('.stack-edge');
  const options = list('[data-path-id]');
  const intro = one('.stack-intro');
  const detail = one('.stack-detail');
  const panel = one('.stack-panel');
  const overview = new URL(dialog ? one('[data-permalink]').href : location.href);
  const peek = one('.stack-peek');
  const pin = dialog?.dataset.current;
  // Some concepts span several layers without forming a new data path.
  const related = {
    observe:{app:'应用字节', vfs:'strace', cache:'驻留页', block:'iostat', device:'设备统计'},
    sync:{buffer:'先 flush', cache:'脏页', journal:'元数据', device:'持久域'},
    dma:{cache:'主机内存', device:'设备端'},
    fs:{extent:'同一文件系统'}, extent:{fs:'同一文件系统'},
    uring:{driver:'另一组队列'}
  };
  const deepLink = id => id === 'all' ? '#architecture' : '#stack-' + id;
  let selected = 'all';
  let current = pin;

  // The grey graph shows connectivity. The coloured arrow is a timed event:
  // commands, DMA traffic and completion messages can follow different paths.
  const view = one('.flow-view');
  const canvas = one('.stack-canvas');
  const line = one('.flow-line');
  const tip = one('.flow-tip');
  const packet = one('.flow-packet');
  const tools = one('.flow-tools');
  const pair = one('[data-compare-flow]');
  const sample = one('[data-sample]');
  const tones = {ctl:'请求', data:'数据', ok:'确认'};
  const name = el => el.querySelector('span').textContent;
  let player, source, destination, distance, fraction = 1;

  function travel(t) {
    fraction = t;
    if (!source || !distance) return;
    const point = line.getPointAtLength(t * distance);
    packet.setAttribute('cx', point.x);
    packet.setAttribute('cy', point.y);
    packet.style.opacity = t < 1 ? '1' : '0';
    line.style.strokeDashoffset = distance * (1 - t);
  }
  function drawArrow() {
    if (!source || !canvas.clientWidth) return;
    // Use the open corridors between columns. Long returns never run over a label.
    const base = canvas.getBoundingClientRect();
    const box = node => {
      const rect = node.getBoundingClientRect();
      return {
        x:rect.left + rect.width / 2 - base.left, y:rect.top + rect.height / 2 - base.top,
        w:rect.width / 2, h:rect.height / 2,
        col:node.classList.contains('col-0') ? 0 : node.classList.contains('col-1') ? 1 : 2
      };
    };
    const a = box(source), b = box(destination);
    const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    let points;
    if (a.col === b.col && Math.abs(a.y - b.y) < base.height * .14) {
      points = [[a.x, a.y + dy * a.h], [b.x, b.y - dy * b.h]];
    } else if (Math.abs(a.y - b.y) < 1 && Math.abs(a.col - b.col) === 1) {
      points = [[a.x + dx * a.w, a.y], [b.x - dx * b.w, b.y]];
    } else {
      const lane = (p, q) => (p.col === 0 || (p.col === 1 && q.col !== 2) ? .29 : .71) * base.width;
      const x = lane(a, b), z = lane(b, a);
      points = [[a.x + Math.sign(x - a.x) * a.w, a.y], [x, a.y]];
      if (x !== z) {
        const crossing = a.y + (dy || -1) * base.height / 16;
        points.push([x, crossing], [z, crossing]);
      }
      points.push([z, b.y], [b.x + Math.sign(z - b.x) * b.w, b.y]);
    }
    const d = 'M' + points.map(p => p.join(' ')).join(' L');
    line.setAttribute('d', d);
    one('.flow-guide').setAttribute('d', d);
    distance = line.getTotalLength();
    line.style.strokeDasharray = distance + ' ' + distance;
    const [x,y] = points.at(-1), [prevX,prevY] = points.at(-2);
    const angle = Math.atan2(y - prevY, x - prevX) * 180 / Math.PI;
    tip.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + angle + ')');
    travel(fraction);
  }
  if ('ResizeObserver' in window) new ResizeObserver(drawArrow).observe(canvas);
  else window.addEventListener('resize', drawArrow);

  function setPath(path) {
    player?.pause();
    source = destination = player = null;
    board.classList.toggle('showing-flow', !!path);
    view.hidden = !path;
    for (const node of nodes) delete node.dataset.cursor;
    if (!path) return;
    const story = detail.querySelector('[data-flow-story]');
    const steps = [...story.content.children];
    const index = one('.flow-index');
    const jumps = list('[data-go-step]');
    index.ontoggle = () => { if (index.open) player?.pause(); };
    jumps.forEach((button, i) => {
      button.onclick = () => {
        player.seek(i);
        index.open = false;
        toTop();
        tools.querySelector('[data-play]').focus({preventScroll:true});
      };
    });
    pair.querySelector('span').textContent = story.dataset.nextLabel;
    one('[data-outcome]').textContent = story.dataset.finishText;
    pair.onclick = () => begin(story.dataset.nextPath, true);
    player = window.StoragePlayer.mount(tools, {
      length:steps.length, progress:travel, duration:4100,
      onPlay() { index.open = false; },
      render(i) {
        const step = steps[i];
        const {src, dst, kind, title} = step.dataset;
        for (const [n, button] of jumps.entries()) {
          if (n === i) button.setAttribute('aria-current', 'step');
          else button.removeAttribute('aria-current');
        }
        if (source) delete source.dataset.cursor;
        if (destination) delete destination.dataset.cursor;
        source = byId.get(src);
        destination = byId.get(dst);
        source.dataset.cursor = 'source';
        destination.dataset.cursor = 'destination';
        board.dataset.action = kind;
        view.classList.toggle('last-step', i === steps.length - 1);
        one('[data-tone]').textContent = tones[kind];
        one('[data-pair]').textContent = name(source) + ' → ' + name(destination);
        one('[data-step-title]').textContent = title;
        one('[data-step-story]').textContent = step.textContent;
        drawArrow();
      }
    });
  }
  function begin(key, immediate = false) {
    select('path-' + key, true);
    toTop();
    if (immediate) tools.querySelector('[data-play]').focus({preventScroll:true});
    if (immediate || !window.StoragePlayer.reduced) player.start();
  }
  document.querySelector('[data-open-flow]')?.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    begin('cold', true);
  });
  sample.addEventListener('click', () => begin('cold', true));
  dialog?.addEventListener('close', () => player?.pause());

  function select(id, save = false) {
    const target = byId.get(id);
    const path = options.find(p => id === 'path-' + p.dataset.pathId);
    const route = new Set(path?.dataset.nodes?.split(' '));
    const auto = !target && !path;
    selected = auto ? 'all' : id;
    const nearby = new Set([id]);
    for (const edge of edges) {
      const {from, to} = edge.dataset;
      const active = target ? from === id || to === id
        : route.has(from) && route.has(to) && path?.dataset.skip !== from + '-' + to;
      if (active) nearby.add(from).add(to);
      edge.classList.toggle('lit', active);
      edge.classList.toggle('dim', !auto && !active);
    }
    for (const node of nodes) {
      const key = node.dataset.node;
      const lit = target ? nearby.has(key) : route.has(key);
      const note = related[id]?.[key];
      if (note) node.dataset.related = note;
      else delete node.dataset.related;
      node.classList.toggle('dim', !auto && !lit && !note);
      node.classList.toggle('lit', lit);
      node.classList.toggle('selected', target === node);
      // A buffered call may return at the cache, before writeback.
      node.classList.toggle('endpoint', key === 'cache' && ['path-hot','path-write','path-map'].includes(id));
      node.classList.toggle('pinned', current === key);
      if (current === key) node.dataset.pin = node.dataset.ch === dialog?.dataset.chapter ? '本篇' : '本节';
      if (current === key) node.setAttribute('aria-current','location');
      else node.removeAttribute('aria-current');
      node.setAttribute('aria-pressed', String(target === node));
    }
    for (const button of options) {
      button.setAttribute('aria-pressed', String(button === path || (auto && button.dataset.pathId === 'all')));
    }
    intro.hidden = !auto;
    detail.hidden = auto;
    if (auto) {
      detail.replaceChildren();
      peek.firstElementChild.textContent = '点选组件查看上下游';
    } else {
      const template = one('[data-info="' + (target ? 'node-' : '') + id + '"]');
      detail.replaceChildren(template.content.cloneNode(true));
      peek.firstElementChild.textContent = target
        ? target.querySelector('strong').textContent + ' · ' + target.querySelector('small').textContent
        : detail.querySelector('h3').textContent;
    }
    setPath(path);
    if (dialog) {
      overview.hash = deepLink(selected);
      one('[data-permalink]').href = overview.href;
    } else if (save && location.hash !== deepLink(selected)) {
      // The user stays on this drawing even when comparing many paths in a row.
      history.replaceState(history.state, '', deepLink(selected));
    }
  }

  for (const node of nodes) {
    // Keep the real chapter link for new tabs and for readers without JS.
    node.setAttribute('role', 'button');
    node.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      select(selected === node.dataset.node ? 'all' : node.dataset.node, true);
    });
    node.addEventListener('keydown', event => {
      if (event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) node.click();
      }
    });
  }
  for (const button of options) {
    button.addEventListener('click', () => {
      const key = button.dataset.pathId;
      if (key === 'all') select('all', true);
      else begin(key);
    });
  }
  function toTop() {
    if (dialog) dialog.scrollTop = 0;
    else board.scrollIntoView({block:'start'});
  }
  peek.addEventListener('click', () => {
    panel.scrollIntoView({block:'start'});
    panel.tabIndex = -1;
    panel.focus({preventScroll:true});
  });
  one('.stack-back').addEventListener('click', () => {
    toTop();
    (byId.get(selected) || one('[aria-pressed="true"]') || options[0]).focus({preventScroll:true});
  });

  if (dialog) {
    // Follow the visible subsection within a chapter where it has a more specific landmark.
    const positions = {
      1:{buffer:'buffer', try:'buffer'},
      2:{names:'inode', unlink:'inode', space:'inode'},
      3:{mapping:'mmap'},
      5:{journal:'journal', choices:'fs', decide:'fs'},
      6:{layers:'volume'},
      7:{flush:'device', media:'device', lab:'device', checkpoint:'device'},
      8:{'row-location':'mmap', 'array-access':'mmap', 'array-demo':'mmap', uring:'uring'}
    };
    for (const link of document.querySelectorAll('[data-open-stack]')) {
      link.setAttribute('aria-haspopup','dialog');
      link.setAttribute('aria-controls',dialog.id);
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !dialog.showModal) return;
        event.preventDefault();
        const heading = document.querySelector('.outline a.here')?.hash.slice(1);
        const entry = link.hash.replace(/^#stack-/, '');
        current = positions[dialog.dataset.chapter]?.[heading] || (heading && heading !== 'more' ? pin : entry);
        select(current);
        dialog.showModal();
        toTop();
      });
    }
    one('[data-locate]').addEventListener('click', () => { select(current); toTop(); });
  } else {
    const example = one('#same-bytes');
    example.addEventListener('toggle', () => {
      if (!example.open && location.hash === '#same-bytes') {
        history.replaceState(history.state, '', deepLink(selected));
      }
    });
    const restore = () => {
      const hash = location.hash;
      player?.pause();
      if (hash === '#same-bytes') {
        example.open = true;
        requestAnimationFrame(() => example.scrollIntoView({block:'start'}));
        return;
      }
      if (hash === '#architecture') select('all');
      else if (hash.startsWith('#stack-')) select(hash.slice(7));
      else return;
      // Native fragment navigation can otherwise place a single node under the header.
      requestAnimationFrame(toTop);
    };
    addEventListener('hashchange', restore);
    if (document.readyState === 'complete') restore();
    else addEventListener('load', restore, {once:true});
    select('all');
  }
})();
