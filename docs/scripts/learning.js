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
    if (target && !target.closest('.io-route,.io-trace')) target.scrollIntoView({block:'start'});
  }
  addEventListener('load', reveal);
  addEventListener('hashchange', reveal);
  notes.addEventListener('toggle', () => {
    if (!notes.open && notes.contains(targetFor(location.hash) || null)) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    window.dispatchEvent(new Event('resize'));
  });
})();
