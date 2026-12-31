/* Native Zensical HTML and search.json, enhanced entirely in the browser. */
(() => {
  'use strict';
  const $ = (s, parent = document) => parent.querySelector(s);
  const $$ = (s, parent = document) => [...parent.querySelectorAll(s)];
  const html = document.documentElement;
  const {path, base, kind} = html.dataset;
  const root = new URL(base + '/', location.href);
  const linkTo = relative => new URL(relative, root).href;
  const lessonPath = /^(linux|hardware|systems|labs)\/[a-z0-9-]+\/$/;
  const memory = new Map();
  const key = 'storage:guide:v1:';
  let useMemory = false;
  function read(name, fallback) {
    try {
      const data = useMemory ? memory.get(name) : localStorage.getItem(key + name);
      return data ? JSON.parse(data) : fallback;
    } catch {return fallback}
  }
  function write(name, data) {
    const value = JSON.stringify(data);
    memory.set(name, value);
    try {localStorage.setItem(key + name, value)}
    catch {useMemory = true}
  }
  let timer;
  function notify(text) {
    const box = $('.toast');
    box.textContent = text;
    clearTimeout(timer);
    timer = setTimeout(() => {box.textContent = ''}, 2100);
  }

  // Common controls. Native dialogs support Escape and restore keyboard focus.
  $('[data-theme-toggle]').onclick = () => {
    const theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
    html.dataset.theme = theme;
    try {localStorage.setItem('storage:theme', theme)} catch {}
  };
  for (const dlg of $$('dialog')) {
    $('[data-close]', dlg).onclick = () => dlg.close();
    dlg.addEventListener('click', e => {
      if (!e.defaultPrevented && e.target.closest('a')) dlg.close();
      if (e.target !== dlg) return;
      const rect = dlg.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right ||
          e.clientY < rect.top || e.clientY > rect.bottom) dlg.close();
    });
  }
  $('[data-menu]').onclick = () => $('#menu').showModal();
  $('[data-open-chapters]')?.addEventListener('click', () => $('#chapters').showModal());

  // Keep status per chapter, so two open tabs cannot overwrite each other's lists.
  const getStatus = (chapter = path) => read('chapter:' + chapter, {});
  const items = $$('[data-item]');
  function reflect() {
    for (const el of items) {
      const status = getStatus(el.dataset.item);
      el.classList.toggle('done', !!status.done);
      el.classList.toggle('saved', !!status.saved);
    }
    if (kind === 'lesson') {
      const status = getStatus();
      const save = $('[data-bookmark]');
      const finish = $('[data-finish]');
      save.setAttribute('aria-pressed', String(!!status.saved));
      save.title = status.saved ? '取消收藏' : '收藏本篇';
      save.setAttribute('aria-label', save.title);
      finish.setAttribute('aria-pressed', String(!!status.done));
      $('span:last-child', finish).textContent = status.done ? '已读完' : '标记为已读';
    }
  }
  function resume() {
    const last = read('last', null);
    const start = $('#start') || $('[data-continue]');
    if (!start || !last || !lessonPath.test(last.path)) return;
    const group = start.dataset.continue;
    if (group && !last.path.startsWith(group)) return;
    const status = getStatus(last.path);
    const anchor = !status.done && status.anchor?.startsWith('#') ? status.anchor : '';
    const nextIsSection = !group && /^(hardware|systems|labs|glossary)\/$/.test(last.next);
    const next = status.done && (lessonPath.test(last.next) || nextIsSection) ? last.next : last.path;
    start.href = linkTo(next + anchor);
    $('span:first-child', start).textContent = group === 'labs/' ? '继续实验' : '继续阅读';
    const caption = $('.resume');
    if (caption) {
      caption.textContent = '上次读到 · ' + last.title;
      caption.href = linkTo(last.path + anchor);
      caption.hidden = false;
    }
  }
  function filter(name) {
    let seen = 0;
    for (const button of $$('[data-filter]')) {
      button.setAttribute('aria-pressed', String(name === button.dataset.filter));
    }
    for (const item of items) {
      item.hidden = name === 'unread' ? item.classList.contains('done') :
        (name !== 'all' && !item.classList.contains(name));
      if (!item.hidden) seen++;
    }
    for (const section of $$('[data-group]')) {
      const count = $$('li:not([hidden])', section).length;
      section.hidden = !count;
      const unit = $('li', section).dataset.item.startsWith('labs/') ? ' 个实验' : ' 篇文章';
      $('[data-count]', section).textContent = count + unit;
    }
    $('.empty').hidden = !!seen;
    $('[data-tally]').textContent = name === 'all' ?
      '已读完 ' + items.filter(i => i.classList.contains('done')).length + ' / ' + items.length :
      '共 ' + seen + ' 项';
  }
  function refresh() {
    reflect();
    resume();
    if (kind === 'contents') filter($('[data-filter][aria-pressed=true]').dataset.filter);
  }
  for (const button of $$('[data-filter]')) button.onclick = () => filter(button.dataset.filter);
  refresh();
  addEventListener('pageshow', refresh);
  addEventListener('storage', refresh);

  if (kind === 'lesson') {
    const nextLink = $('.pager a:last-child');
    const next = nextLink && nextLink.pathname.startsWith(root.pathname)
      ? nextLink.pathname.slice(root.pathname.length) : '';
    const record = () => write('last', {path, title:$('.prose h1').textContent, next});
    record();
    addEventListener('pageshow', record);
    document.addEventListener('visibilitychange', () => {if (!document.hidden) record()});
    for (const [selector, property, on, off] of [
      ['[data-bookmark]', 'saved', '已收藏，可在全部章节中查看', '已取消收藏'],
      ['[data-finish]', 'done', '已标记为读完', '已取消已读标记']
    ]) {
      $(selector).onclick = () => {
        const status = getStatus();
        status[property] = !status[property];
        write('chapter:' + path, status);
        reflect();
        notify(useMemory ? '浏览器限制存储，仅本页有效' : (status[property] ? on : off));
      };
    }
  }

  // Reading controls and a section-level resume point (stable across screen sizes).
  if ($('.prose')) {
    const font = $('[data-font]');
    const sizes = [17, 19, 21, 16];
    let size = read('size', sizes[0]);
    if (!sizes.includes(size)) size = sizes[0];
    const changeSize = () => {
      html.style.setProperty('--reading', size + 'px');
      font.title = '调整字号，当前 ' + size + ' px';
    };
    changeSize();
    font.onclick = () => {
      size = sizes[(sizes.indexOf(size)+1) % sizes.length];
      write('size', size);
      changeSize();
      notify('正文字号 ' + size + ' px');
    };
    const focus = $('[data-focus]');
    focus.onclick = () => {
      const active = html.classList.toggle('focused');
      focus.setAttribute('aria-pressed', String(active));
      focus.title = active ? '退出专注阅读' : '专注阅读';
      focus.setAttribute('aria-label', focus.title);
      if (active) notify('按 Esc 退出专注阅读');
    };
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && html.classList.contains('focused') && !$('dialog[open]')) focus.click();
    });
    const toc = $$('.outline a[href^="#"]:not(.to-top)');
    const heads = toc.map(a => document.getElementById(decodeURIComponent(a.hash.slice(1))));
    const inOutline = heading => heading?.getClientRects().length &&
      !(heading instanceof HTMLDetailsElement && !heading.open);
    const progress = $('.read-progress');
    const topLink = $('.float-top');
    const interactive = $$('.prose .diagram, .prose .model, .prose .io-widget, .prose .io-download,' +
      ' .prose .scene-links, .prose .lesson-tools, .prose .lesson-more>summary, .pager');
    let current = -2;
    let requested = false;
    const update = () => {
      requested = false;
      const max = Math.max(1, html.scrollHeight - innerHeight);
      progress.style.transform = 'scaleX(' + Math.min(1, scrollY / max) + ')';
      // On phones keep the floating link clear of diagrams and their controls.
      const overlaps = innerWidth <= 880 && interactive.some(el => {
        const rect = el.getBoundingClientRect();
        return rect.top < innerHeight - 14 && rect.bottom > innerHeight - 70;
      });
      topLink.classList.toggle('shown', scrollY > innerHeight && !overlaps);
      let index = -1;
      heads.forEach((heading, i) => {
        if (inOutline(heading) && heading.getBoundingClientRect().top <= 140) index = i;
      });
      if (scrollY > 0 && scrollY >= max - 2) {
        heads.forEach((heading, i) => {if (inOutline(heading)) index = i});
      }
      if (current === index) return;
      current = index;
      toc.forEach((a, i) => a.classList.toggle('here', index === i));
      if (kind === 'lesson') {
        const anchor = toc[index]?.hash || '';
        const status = getStatus();
        if (status.anchor !== anchor) write('chapter:' + path, {...status, anchor});
      }
    };
    const schedule = () => {
      if (!requested) requestAnimationFrame(update);
      requested = true;
    };
    addEventListener('scroll', schedule, {passive:true});
    addEventListener('resize', schedule);
    addEventListener('load', schedule);
    if (interactive.length && 'ResizeObserver' in window) new ResizeObserver(schedule).observe($('.prose'));
    schedule();

    for (const table of $$('.prose table')) {
      const wrapper = document.createElement('div');
      wrapper.className = 'table-scroll';
      wrapper.tabIndex = 0;
      wrapper.setAttribute('role','region');
      wrapper.setAttribute('aria-label','表格，内容较宽时可横向滚动');
      table.before(wrapper);
      wrapper.append(table);
    }
    for (const pre of $$('.prose pre')) {
      const container = document.createElement('div');
      container.className = 'code-box';
      const row = document.createElement('div');
      row.className = 'code-head';
      const lang = pre.closest('[class*="language-"]')?.className.match(/language-(\S+)/)?.[1];
      row.textContent = lang && lang !== 'text' ? lang : '示意';
      // Make horizontally overflowing examples reachable without a pointer.
      pre.tabIndex = 0;
      pre.setAttribute('role', 'region');
      pre.setAttribute('aria-label', row.textContent + '代码块，使用方向键横向滚动');
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = '复制';
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(pre.textContent.replace(/\n$/, ''));
          copy.textContent = '已复制';
          setTimeout(() => {copy.textContent = '复制'}, 1700);
        } catch {
          const range = new Range();
          range.selectNodeContents(pre);
          getSelection().removeAllRanges();
          getSelection().addRange(range);
          notify('已选中代码，请手动复制');
        }
      };
      row.append(copy);
      pre.before(container);
      container.append(row, pre);
    }
  }

  // Filter the glossary without hiding entries from readers who disable JavaScript.
  const termQuery = $('#term-query');
  if (termQuery) {
    const groups = $$('.prose h2');
    const terms = $$('.prose h3').map(heading => {
      const definition = heading.nextElementSibling;
      const label = heading.textContent + ' ' + definition.firstChild.textContent;
      return {heading, definition, label:label.normalize('NFKC').toLowerCase()};
    });
    const apply = () => {
      const tokens = termQuery.value.toLowerCase().normalize('NFKC').trim().split(/\s+/);
      let total = 0;
      for (const {heading, definition, label} of terms) {
        heading.hidden = definition.hidden = !tokens.every(word => label.includes(word));
        if (!heading.hidden) total++;
      }
      groups.forEach((group,i) => {
        let el = group.nextElementSibling;
        while (el && el.tagName !== 'H2' && el.hidden) el = el.nextElementSibling;
        const hidden = !el || el.tagName === 'H2';
        group.hidden = hidden;
        const toc = $$('.outline a')[i];
        if (toc) toc.hidden = hidden;
      });
      $('#term-tally').textContent = total ? total + ' 个词条' : '未匹配';
      dispatchEvent(new Event('resize'));
    };
    const showAnchor = () => {
      if (!location.hash) return;
      const target = document.getElementById(location.hash.slice(1));
      if (target?.hidden) {
        termQuery.value = '';
        apply();
        target.scrollIntoView();
      }
    };
    termQuery.oninput = apply;
    window.addEventListener('hashchange', showAnchor);
    apply();
  }

  // Literal, case-insensitive CJK search over Zensical's heading-level index.
  const dialog = $('#search'), query = $('#query'), results = $('#results');
  const searchBody = $('.search-body'), label = $('.search-status');
  const normalize = s => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  let index, selected = 0;
  async function loadIndex() {
    const response = await fetch(linkTo('search.json'));
    if (!response.ok) throw Error('index unavailable');
    const data = await response.json();
    const plain = document.createElement('template');
    const entries = data.items.map(item => {
      plain.innerHTML = item.text;
      const text = plain.content.textContent.replace(/\s+/g, ' ').trim();
      const title = item.title;
      const trail = item.path.join(' / ');
      return {text,title,trail,location:item.location,level:item.level,
        t:normalize(title),p:normalize(trail),body:normalize(text)};
    });
    const diagramIndex = $('#diagram-search');
    const views = [['map','架构图',''],['read','读取流程图','-read'],['write','写入流程图','-write']];
    for (const el of diagramIndex?.content.children || []) {
      const {name,link} = el.dataset;
      for (const [key,label,suffix] of views) {
        const title = name + ' · ' + label;
        const text = el.dataset[key];
        const trail = '系统架构 / 图解';
        const aliases = key === 'map' ? '结构图 读写流程图' : (key === 'read' ? '读流程图 读路径' : '写流程图 写路径') + ' 时序图';
        entries.push({title,text,trail,location:link+suffix,level:3,view:key,
          t:normalize(title),p:normalize(trail),body:normalize(text+' '+aliases)});
      }
    }
    const linuxIndex = $('#linux-search');
    for (const el of linuxIndex?.content.children || []) {
      const {label, file, link, mode, terms} = el.dataset;
      // The reading titles use everyday questions. Match a technical search to
      // its first explanation without duplicating the Markdown search result.
      if (el.hasAttribute('data-first')) {
        const entry = entries.find(item => item.location === link);
        if (entry) {
          entry.title = label;
          entry.t = normalize(label);
          entry.text = el.textContent.trim() + ' ' + entry.text;
          entry.body = normalize(entry.text + ' ' + terms);
          entry.topics = normalize(terms).split(' ');
        }
        continue;
      }
      const title = label + (file ? ' · 实验' : mode ? ' · 流程图' : '');
      const text = el.textContent.trim();
      const trail = 'Linux 存储栈 / ' + (file ? '实验' : '图解');
      const aliases = file ? file + ' 动手验证 ' + terms : terms ||
        (mode === 'write' ? '写入流程 写流程 写路径' : mode ? '读取流程 读流程 读路径' : '流程图 时序图');
      entries.push({title,text,trail,location:link,level:3,lab:!!file,
        topics:link.startsWith('linux/#') ? normalize(aliases).split(' ').filter(word => word !== 'linux存储栈') : [],
        view:mode ? (mode === 'write' ? 'write' : 'read') : link === 'linux/#architecture' ? 'map' : undefined,
        t:normalize(title),p:normalize(trail),body:normalize(text + ' ' + aliases)});
    }
    return entries;
  }
  function openSearch() {
    if (dialog.open) return;
    dialog.showModal();
    query.focus();
    query.select();
    if (!index) index = loadIndex().catch(() => {index = null; return null});
    render();
  }
  $('[data-search]').onclick = openSearch;
  document.addEventListener('keydown', e => {
    if (e.isComposing || $('dialog[open]') || e.target.matches('textarea,input,select,[contenteditable]')) return;
    if (e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      openSearch();
    }
  });
  function addText(parent, text, terms) {
    const lower = text.toLowerCase();
    let pos = 0;
    while (pos < text.length) {
      const match = terms.map(term => ({term, i:lower.indexOf(term, pos)}))
        .filter(({i}) => i >= 0).sort((a,b) => a.i - b.i)[0];
      if (!match) {parent.append(text.slice(pos)); break}
      const end = match.i + match.term.length;
      const mark = document.createElement('mark');
      mark.textContent = text.slice(match.i, end);
      parent.append(text.slice(pos, match.i), mark);
      pos = end;
    }
  }
  let generation = 0;
  async function render() {
    const turn = ++generation;
    const term = normalize(query.value).replace(/\braid(?=\d)/g, 'raid ')
      .replace(/([a-z\d])\s*(读|读取|写|写入)动画$/, '$1 $2流程')
      .replace(/([a-z\d])(架构图|结构图|读写流程|读(?:取)?流程|写(?:入)?流程|时序图|读路径|写路径|动画)/g, '$1 $2')
      .replace(/(\S)(实验|动手验证)$/, '$1 $2');
    const view = /架构图|结构图|读写流程/.test(term) ? 'map' :
      /读(?:取)?流程|读路径/.test(term) ? 'read' :
      /写(?:入)?流程|写路径/.test(term) ? 'write' : null;
    const words = [...new Set(term.split(' ').filter(Boolean))];
    results.replaceChildren();
    selected = 0;
    searchBody.scrollTop = 0;
    $('#suggest').hidden = !!term;
    label.textContent = '';
    if (!term) return;
    label.textContent = '正在检索…';
    const all = await index;
    if (turn !== generation) return;
    if (!all) {label.textContent = '搜索索引加载失败，请检查网络后重新打开搜索。';return}
    const ranked = [];
    for (const entry of all) {
      const {t,p,body,level} = entry;
      const intro = level === 1 && p.includes(term);
      let score = (t === term ? 250 : t.includes(term) ? 70 : 0) + (level === 1 ? 12 : 0);
      if (intro) score += 74;
      if (entry.topics?.includes(term.replaceAll(' ', ''))) score += 320;
      if (view && entry.view === view) score += 135;
      if (entry.lab && /实验|动手验证|\.py$/.test(term)) score += 95;
      if (body.includes(term)) score += words.length > 1 ? 64 : 5;
      if (entry.location.startsWith('reading/#')) score -= 22;
      if (entry.location.endsWith('#sources')) score -= 10;
      let found = true;
      for (const w of words) {
        const s = t.includes(w) ? 35 : p.includes(w) ? (level === 1 ? 24 : 4) : body.includes(w) ? 8 : 0;
        if (s === 0) {found = false;break}
        score += s;
      }
      if (found) ranked.push({score,entry});
    }
    ranked.sort((a,b) => b.score - a.score);
    label.textContent = ranked.length ? '找到 ' + ranked.length + ' 处匹配' :
      '没有找到相关内容。可以试试更短的中文词或英文缩写。';
    for (const {entry} of ranked) {
      const a = document.createElement('a');
      a.href = linkTo(entry.location);
      const crumb = document.createElement('small');
      crumb.textContent = entry.trail;
      const title = document.createElement('strong');
      addText(title,entry.title,words);
      const content = document.createElement('p');
      const pos = Math.min(...words.map(w => entry.body.indexOf(w)).filter(n => n >= 0));
      const start = !entry.t.includes(term) && Number.isFinite(pos) ? Math.max(0,pos - 14) : 0;
      addText(content,(start ? '…' : '') + entry.text.slice(start,start+98),words);
      a.append(crumb,title,content);
      if (!results.childElementCount) a.classList.add('active');
      results.append(a);
    }
  }
  query.addEventListener('input', render);
  query.addEventListener('keydown', event => {
    if (event.isComposing || !results.childElementCount) return;
    const links = [...results.children];
    if (event.key === 'Enter') {event.preventDefault();links[selected].click();return}
    if (!['ArrowUp','ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    selected = (selected + direction + links.length) % links.length;
    links.forEach((el,i) => el.classList.toggle('active',i === selected));
    links[selected].scrollIntoView({block:'nearest'});
  });
  for (const chip of $$('[data-term]')) chip.onclick = () => {
    query.value = chip.dataset.term;
    query.focus();
    render();
  };
})();
