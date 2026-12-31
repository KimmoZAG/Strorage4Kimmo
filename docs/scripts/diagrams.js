/* Enhance the static diagrams. No network or diagram renderer is required. */
(() => {
  'use strict';
  const diagrams = [...document.querySelectorAll('.diagram')];
  const finders = new Map();

  function enhanceMessages(seq) {
    const messages = [...seq.querySelectorAll('.message')];
    const notes = seq.querySelector('.seq-note');
    const lanes = [...seq.querySelectorAll('.lanes span')];
    const actor = notes.querySelector('[role=status] b');
    const detail = notes.querySelector('[role=status] span');
    const buttons = [];
    let path;
    function show(current) {
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === current)));
      const msg = messages[current];
      path = msg.querySelector('.signal');
      const from = (parseInt(msg.style.getPropertyValue('--from'),10) - 50) / 100;
      const to = (parseInt(msg.style.getPropertyValue('--to'),10) - 50) / 100;
      lanes.forEach((el,i) => {
        el.classList.toggle('sending', i === from);
        el.classList.toggle('receiving', i === to);
      });
      actor.textContent = msg.querySelector('.actors').textContent;
      detail.textContent = msg.querySelector('.explain').textContent;
    }
    messages.forEach((msg, i) => {
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'select-message';
      select.setAttribute('aria-label', '第 ' + (i + 1) + ' 步，' + msg.querySelector('.actors').textContent +
        '，' + msg.querySelector('.msg-label').lastChild.textContent);
      select.addEventListener('click', () => player.seek(i));
      msg.append(select);
      buttons.push(select);
    });
    notes.hidden = false;
    const player = window.StoragePlayer.mount(notes.querySelector('.flow-tools'), {
      length:messages.length, render:show,
      progress(fraction) {
        path.style.setProperty('--travel', (fraction * 100) + '%');
        path.classList.toggle('sending', fraction < 1);
      },
      // Keep all lanes and the controls in view on a phone when possible.
      onPlay() {
        const box = seq.getBoundingClientRect();
        const dialog = seq.closest('dialog');
        const top = dialog ? dialog.querySelector('.map-head').getBoundingClientRect().bottom
          : document.querySelector('.mast').getBoundingClientRect().bottom;
        const bottom = dialog ? dialog.getBoundingClientRect().bottom : innerHeight;
        if (box.top < top || box.bottom > bottom) seq.scrollIntoView({block:'start'});
      }
    });
  }

  function zoom(fig, toggle) {
    window.StoragePlayer.stop();
    const opened = fig.closest('dialog');
    if (opened) {opened.close(); return}
    const dialog = document.createElement('dialog');
    dialog.className = 'diagram-dialog';
    dialog.setAttribute('aria-label', fig.querySelector('.map-name').textContent + ' 图解');
    const placeholder = document.createElement('div');
    placeholder.style.height = fig.offsetHeight + 'px';
    placeholder.className = 'map-placeholder';
    fig.replaceWith(placeholder);
    dialog.append(fig);
    document.body.append(dialog);
    toggle.lastChild.textContent = '关闭';
    toggle.removeAttribute('aria-haspopup');
    let localLink;
    dialog.addEventListener('close', () => {
      placeholder.replaceWith(fig);
      toggle.lastChild.textContent = '放大';
      toggle.setAttribute('aria-haspopup', 'dialog');
      dialog.remove();
      if (localLink) {
        location.hash = localLink;
        document.getElementById(localLink.slice(1))?.scrollIntoView({block:'start'});
      } else {
        toggle.focus({preventScroll:true});
        if (toggle.getBoundingClientRect().top < 0) fig.scrollIntoView({block:'start'});
      }
      window.dispatchEvent(new Event('resize'));
    }, {once:true});
    dialog.addEventListener('click', event => {
      const anchor = event.target.closest('a[href^="#"]');
      if (anchor && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault();
        localLink = anchor.hash;
        dialog.close();
        return;
      }
      if (event.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right ||
            event.clientY < r.top || event.clientY > r.bottom) dialog.close();
      }
    });
    dialog.showModal();
    toggle.focus({preventScroll:true});
  }

  for (const fig of diagrams) {
    const bar = fig.querySelector('.map-tabs');
    const tabs = [...bar.querySelectorAll('button')];
    const panels = [...fig.querySelectorAll('.map-panel')];
    const expand = fig.querySelector('.map-expand');
    const select = (n, fromUser = false) => {
      window.StoragePlayer.stop();
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === n));
        tab.tabIndex = i === n ? 0 : -1;
        panels[i].hidden = i !== n;
      });
      if (fromUser) {
        // Give the current tab a stable, shareable URL without creating history on every step.
        const hash = n === 0 ? fig.id : panels[n].id;
        try {history.replaceState(history.state, '', '#' + hash)} catch {}
        window.dispatchEvent(new Event('resize'));
      }
    };
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', fig.querySelector('.map-name').textContent + ' 视图');
    tabs.forEach((tab, i) => {
      tab.setAttribute('role', 'tab');
      tab.onclick = () => select(i, true);
      tab.onkeydown = event => {
        const target = {ArrowRight:(i+1)%tabs.length, ArrowLeft:(i+tabs.length-1)%tabs.length,
                        Home:0, End:tabs.length-1}[event.key];
        if (!Number.isInteger(target)) return;
        event.preventDefault();
        tabs[target].focus();
        select(target, true);
      };
      panels[i].setAttribute('role', 'tabpanel');
      panels[i].setAttribute('aria-labelledby', tab.id);
      panels[i].tabIndex = 0;
      finders.set('#' + panels[i].id, () => {select(i); return fig});
    });
    finders.set('#' + fig.id, () => {select(0); return fig});
    fig.querySelectorAll('.seq').forEach(enhanceMessages);
    expand.onclick = () => zoom(fig, expand);
    fig.classList.add('enhanced');
    bar.hidden = expand.hidden = false;
    select(0);
  }
  function reveal() {
    const resolve = finders.get(location.hash);
    if (resolve) {
      const fig = resolve();
      const notes = fig.closest('details.lesson-more');
      if (notes) notes.open = true;
      fig.scrollIntoView({block:'start'});
    }
  }
  window.addEventListener('hashchange', reveal);
  window.addEventListener('load', reveal);
})();
