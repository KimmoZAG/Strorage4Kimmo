/* Keep reference material out of the first read. Direct links, including old
   bookmarks and saved progress, must still arrive at the requested paragraph. */
(() => {
  const notes = document.querySelector('details.lesson-more');
  if (!notes) return;
  const targetFor = hash => {
    try { return hash && document.getElementById(decodeURIComponent(hash.slice(1))); }
    catch { return null; }
  };
  function openFor(hash) {
    const target = targetFor(hash);
    if (!target || !notes.contains(target)) return;
    notes.open = true;
    for (let parent = target.parentElement; parent && parent !== notes; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    return target;
  }
  openFor(location.hash);
  // Quick links can replay even if the browser is already at this fragment.
  document.querySelectorAll('[data-start-steps]').forEach(link => {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.button !== 0) return;
      const panel = openFor(link.hash);
      if (!panel) return;
      const fig = panel.closest('figure');
      if (!fig || !fig.classList.contains('enhanced')) return;
      event.preventDefault();
      const tab = fig.querySelector('[aria-controls="' + panel.id + '"]');
      tab.click();
      fig.scrollIntoView({block:'start'});
      const range = panel.querySelector('.flow-scrub input');
      range.value = 1;
      range.dispatchEvent(new Event('input'));
      const play = panel.querySelector('[data-play]');
      play.focus({preventScroll:true});
      play.click();
    });
  });
  // Reveal before fragment navigation. The diagram scripts select their own tabs.
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || link.origin !== location.origin ||
        link.pathname !== location.pathname || link.search !== location.search) return;
    openFor(link.hash);
  });
  function reveal() {
    const target = openFor(location.hash);
    if (target && !target.closest('.io-route,.diagram')) target.scrollIntoView({block:'start'});
  }
  addEventListener('load', reveal);
  addEventListener('hashchange', reveal);
  // Native toggle notifications may be coalesced. Clear a folded target before
  // the next frame so an immediate reload or copy does not reopen old notes.
  new MutationObserver(() => {
    if (!notes.open && notes.contains(targetFor(location.hash) || null)) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    window.dispatchEvent(new Event('resize'));
  }).observe(notes, {attributes:true, attributeFilter:['open']});
})();
