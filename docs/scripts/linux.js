/* Linux storage lab. The page and readouts work entirely in the reader's browser. */
(() => {
  'use strict';
  const one = (root, selector) => root.querySelector(selector);
  const many = (root, selector) => [...root.querySelectorAll(selector)];
  const route = document.querySelector('.io-route');

  function setupRoute() {
    const nav = one(route, '.io-tabs');
    const tabs = many(nav, 'button');
    const paths = many(route, '.io-path');
    const stages = [];
    const save = id => {
      try {history.replaceState(history.state, '', '#' + id)} catch {}
    };
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', '读写路径');
    function switchPath(index, user = false) {
      paths.forEach((p, i) => {
        p.hidden = i !== index;
        tabs[i].tabIndex = i === index ? 0 : -1;
        tabs[i].setAttribute('aria-selected', String(i === index));
      });
      if (user) stages[index](0, true);
    }
    paths.forEach((path, i) => {
      const tab = tabs[i];
      const nodes = many(path, '.io-node');
      const info = many(path, '.io-info');
      const panel = one(path, '.io-panel');
      const active = one(panel, '.io-active');
      const prev = one(panel, '[data-prev]');
      const next = one(panel, '[data-next]');
      let current = 0;
      function show(n, user = false) {
        if (n < 0 || n >= nodes.length) return;
        current = n;
        nodes.forEach((node, k) => {
          node.setAttribute('aria-pressed', String(n === k));
          node.classList.toggle('passed', k < n);
          info[k].hidden = k !== n;
        });
        prev.setAttribute('aria-disabled', String(!n));
        next.setAttribute('aria-disabled', String(n === nodes.length - 1));
        if (user) save(n ? info[n].id : path.id);
      }
      nodes.forEach((button, k) => {
        button.hidden = false;
        active.append(info[k]);
        button.onclick = () => show(k, true);
      });
      show(0);
      stages.push(show);
      panel.hidden = false;
      prev.onclick = () => show(current - 1, true);
      next.onclick = () => show(current + 1, true);
      tab.setAttribute('role', 'tab');
      path.setAttribute('role', 'tabpanel');
      path.setAttribute('aria-labelledby', tab.id);
      tab.onclick = () => switchPath(i, true);
      tab.onkeydown = event => {
        const n = {Home:0, End:tabs.length - 1, ArrowLeft:(i + tabs.length - 1) % tabs.length,
          ArrowRight:(i + 1) % tabs.length}[event.key];
        if (!Number.isInteger(n)) return;
        event.preventDefault();
        tabs[n].focus();
        switchPath(n, true);
      };
    });
    nav.hidden = false;
    route.classList.add('io-ready');
    switchPath(0);
    function reveal() {
      const target = location.hash.slice(1);
      paths.forEach((p, i) => {
        const k = many(p, '.io-info').findIndex(x => x.id === target);
        if (p.id !== target && k < 0) return;
        switchPath(i);
        stages[i](Math.max(k, 0));
        route.scrollIntoView({block:'start'});
      });
    }
    addEventListener('load', reveal);
    addEventListener('hashchange', reveal);
  }
  if (route) setupRoute();

  const page = document.querySelector('.io-range');
  if (page) {
    const input = one(page, 'input');
    const size = one(page, 'select');
    const bytes = many(page, '[data-byte]');
    function draw() {
      const first = Number(input.value), length = Number(size.value);
      const left = Math.min(length, 4096 - first);
      const covered = left && left < length ? 2 : 1;
      one(page, '[data-offset]').textContent = first;
      bytes.forEach(cell => {
        const index = Number(cell.dataset.byte);
        cell.classList.toggle('touched', index >= first && index < first + length);
      });
      one(page, 'output').textContent = '覆盖 ' + covered + ' 页，第 0 页取 ' + left +
        ' 字节，第 1 页取 ' + (length - left) + ' 字节。';
    }
    input.oninput = size.onchange = draw;
    one(page, '.range-tools').hidden = false;
    draw();
  }

  const results = document.querySelector('.io-results');
  function setupResults(box) {
    const names = ['write', 'sync', 'read1', 'read2'];
    const labels = ['写入与 flush', 'fsync 等待', '首读', '复读'];
    const buttons = many(box, 'button[data-stage]');
    const meters = many(box, '.result-meter');
    const fields = many(box, '.result-stats b');
    const form = one(box, 'form');
    const input = one(form, 'textarea');
    const details = one(box, 'details');
    const error = one(form, '.result-error');
    // Column units: bytes returned to the application, process bytes, I/Os, 512-byte sectors, µs.
    function parse(raw) {
      const lines = raw.trim().split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (lines[0]?.startsWith('阶段 ')) lines.shift();
      if (lines.length !== names.length) return null;
      const rows = [];
      for (const [i, line] of lines.entries()) {
        const [name, ...values] = line.split(/\s+/);
        if (name !== names[i] || values.length !== 5) return null;
        const numbers = [];
        for (const [j, token] of values.entries()) {
          if (token === '?' && j >= 1 && j <= 3) {numbers.push(null); continue}
          if (!/^\d+$/.test(token) || !Number.isSafeInteger(Number(token) * (j === 3 ? 512 : 1))) return null;
          numbers.push(Number(token));
        }
        if (i === 1 && numbers[0] !== 0) return null;
        rows.push(numbers);
      }
      return rows;
    }
    const sample = parse(box.nextElementSibling?.querySelector('pre')?.textContent || '');
    if (!sample) return;
    let rows = sample;
    const format = (value, digits=2) => value.toLocaleString('zh-CN', {maximumFractionDigits:digits});
    const fmtBytes = value => {
      if (value === null) return '缺测';
      const unit = value >= 2**30 ? 3 : value >= 2**20 ? 2 : value >= 2**10 ? 1 : 0;
      return format(value / 1024**unit, 3) + ' ' + ['B', 'KiB', 'MiB', 'GiB'][unit];
    };
    function explain(i, [app, process, count, sectors]) {
      const missing = sectors === null || count === null || process === null;
      const drive = sectors === null ? null : sectors * 512;
      if (missing) return '部分计数不可用。问号不表示零，请先检查 /proc/self/io、文件所在挂载点和对应的统计节点。';
      if (i === 0) return drive === 0 ?
        '本窗口没有新增设备写扇区。应用已交出数据，进程写入量可能已被记账，实际写回可延后到下一窗口。' :
        '写入期间已记录设备写入。后台写回或其他任务也可能在这段时间完成。继续看同步时还发生了什么。';
      if (i === 1) return drive === 0 ?
        '同步没有带来新的写扇区。此前的写回、设备刷新和等待仍可能需要时间。' :
        '同步没有新交给文件的应用字节。设备写入可能包括前一阶段的脏数据、日志、元数据和其他任务。';
      if (app === 0) return '应用没有返回数据。先排查文件长度、偏移和短读。';
      if (process === 0) return drive > 0 ?
        '进程没有新增存储读取，设备却有读流量。设备计数覆盖其他进程和在途请求，不能当成本进程未命中量。' :
        '应用读到内容，存储层没有新增读取，符合缓存命中的预期。此处用时包括内存复制。';
      if (!drive) return '进程读量增加，设备读扇区没有增加。检查计量时机、虚拟化和设备映射，再做一次对照。';
      return '本进程和设备都记录了读取。' + (count ?
        '这个设备窗口的平均读请求为 ' + fmtBytes(drive / count) + '。' : '') +
        (i === 3 ? '复读仍有存储读取，可检查内存压力和实际缓存路径。' : '再对比同一文件的复读结果。');
    }
    function render(index) {
      const row = rows[index];
      const [app, process, count, sectors, us] = row;
      const values = [app, process, sectors === null ? null : sectors * 512];
      // Use one scale for every stage. Null is distinct from an observed zero.
      const maximum = Math.max(1, ...rows.flatMap(r => [r[0], r[1] ?? 0, (r[3] ?? 0) * 512]));
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
      meters.forEach((m, i) => {
        const value = values[i];
        m.classList.toggle('missing', value === null);
        one(m, 'i').style.width = ((value || 0) * 100 / maximum) + '%';
        one(m, 'b').textContent = fmtBytes(value);
        one(m, 'b').title = value === null ? '不可用' : format(value) + ' 字节';
      });
      fields[0].textContent = count === null ? '缺测' : format(count);
      fields[1].textContent = sectors === null ? '缺测' : format(sectors);
      fields[2].textContent = format(us / 1000, 3) + ' ms';
      one(box, '.result-note').textContent = labels[index] + '。' + explain(index, row);
      one(box, '[data-origin]').textContent = rows === sample ? 'WSL 2 实测' : '我的数据';
    }
    buttons.forEach((b, i) => {b.onclick = () => render(i)});
    function restore(dataset) {
      rows = dataset;
      error.textContent = '';
      input.removeAttribute('aria-invalid');
      details.open = false;
      render(1);
      buttons[1].focus({preventScroll:true});
      box.scrollIntoView({block:'nearest'});
    }
    form.onsubmit = event => {
      event.preventDefault();
      const data = parse(input.value);
      if (data) {restore(data); return}
      error.textContent = '请按 write、sync、read1、read2 的顺序粘贴四行。每行名称后有五个数，缺测计数可用 ?。';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    };
    form.onreset = () => restore(sample);
    render(1);
    box.hidden = false;
  }
  if (results) setupResults(results);

  for (const button of document.querySelectorAll('[data-io-copy]')) {
    button.hidden = false;
    const command = one(button.parentElement, 'code');
    const caption = one(button, 'span:last-child');
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(command.textContent);
        caption.textContent = '已复制';
      } catch {
        const selection = new Range();
        selection.selectNodeContents(command);
        getSelection().removeAllRanges();
        getSelection().addRange(selection);
        caption.textContent = '已选中';
      }
      setTimeout(() => {caption.textContent = '复制'}, 1700);
    };
  }
})();
