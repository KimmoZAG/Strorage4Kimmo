/* The atlas entries are the single source of both comparisons and diagram links. */
(() => {
  'use strict';
  const table = document.getElementById('compare');
  if (!table) return;
  const selectors = [...table.querySelectorAll('select')];
  const examples = [...table.querySelectorAll('button[data-a]')];
  const rows = [...table.querySelectorAll('[data-field]')];
  const items = new Map();
  const optionGroups = document.createDocumentFragment();
  for (const section of document.querySelectorAll('.plate-groups > div')) {
    const group = document.createElement('optgroup');
    group.label = section.querySelector('h3').textContent;
    for (const anchor of section.querySelectorAll('a[data-id]')) {
      const name = anchor.querySelector('span').textContent;
      const id = anchor.dataset.id;
      items.set(id, {name, link: anchor.href, ...anchor.dataset});
      group.append(new Option(name, id));
    }
    optionGroups.append(group);
  }
  if (items.size < 2) return;
  for (const selector of selectors) selector.append(optionGroups.cloneNode(true));
  let pair = [examples[0].dataset.a, examples[0].dataset.b];
  const params = new URLSearchParams(location.search);
  const preselected = [params.get('left'), params.get('right')];
  if (preselected.every(id => items.has(id)) && preselected[0] !== preselected[1]) pair = preselected;
  function render(selected, change = true) {
    pair = selected;
    selectors.forEach((selector, index) => {
      const item = items.get(pair[index]);
      selector.value = pair[index];
      for (const row of rows) {
        const cell = row.cells[index+1];
        cell.querySelector('span').textContent = item[row.dataset.field];
        const link = cell.querySelector('a');
        if (link) {
          link.href = item.link + link.dataset.suffix;
          link.setAttribute('aria-label', item.name + ' ' + link.textContent);
        }
      }
    });
    for (const button of examples) {
      button.setAttribute('aria-pressed', String(pair[0] === button.dataset.a && pair[1] === button.dataset.b));
    }
    if (change) {
      table.querySelector('.compare-status').textContent =
        '当前对照 ' + pair.map(id => items.get(id).name).join(' 和 ');
      const url = new URL(location.href);
      url.searchParams.set('left', pair[0]);
      url.searchParams.set('right', pair[1]);
      url.hash = 'compare';
      try { history.replaceState(history.state, '', url) } catch {}
    }
  }
  selectors.forEach((selector, i) => selector.onchange = () => {
    const selected = pair.slice();
    if (selector.value === pair[1-i]) selected[1-i] = pair[i];
    selected[i] = selector.value;
    render(selected);
  });
  for (const button of examples) {
    button.onclick = () => render([button.dataset.a,button.dataset.b]);
  }
  render(pair, false);
  table.hidden = false;
  document.querySelector('.compare-link').hidden = false;
  if (location.hash === '#compare') window.addEventListener('load', () => table.scrollIntoView());
})();
