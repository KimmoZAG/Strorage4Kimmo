/* A single, explicitly started clock for the map and the sequence diagrams.
   Step duration is reading time, never a claim about measured I/O latency. */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let active;
  const stop = () => active?.pause();
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  addEventListener('pagehide', stop);
  addEventListener('beforeprint', stop);
  document.addEventListener('close', stop, true);
  document.addEventListener('toggle', event => {
    if (event.target instanceof HTMLDetailsElement && !event.target.open &&
        active && event.target.contains(active.tools)) stop();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') stop();
  });

  function mount(tools, {length, render, progress, duration = 4400, startAt = 0, onPlay}) {
    const one = s => tools.querySelector(s);
    const play = one('[data-play]');
    const back = one('[data-back],[data-prev]');
    const next = one('[data-next]');
    const speed = one('select');
    const range = one('input');
    const label = one('.seq-pos');
    let current = 0, elapsed = 0, last, frame;
    let state;
    const api = {tools, pause, start, seek, get index() {return current}, get running() {return state === 'running'}};
    const watch = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
      if (api.running && !entries.at(-1).isIntersecting) pause();
    });
    function update(stateName) {
      state = stateName;
      tools.dataset.state = state;
      one('[data-play] span:last-child').textContent =
        {ready:'播放', running:'暂停', paused:'继续', ended:'重播'}[state];
    }
    function draw() {
      if (progress) progress(reduce.matches ? 1 : Math.min(1, elapsed / 1800));
    }
    function show(index, user) {
      current = index;
      elapsed = 0;
      range.value = current + 1;
      range.max = length;
      label.textContent = '第 ' + (current + 1) + ' / ' + length + ' 步';
      range.setAttribute('aria-valuetext', label.textContent);
      back.setAttribute('aria-disabled', String(!current));
      next.setAttribute('aria-disabled', String(current === length - 1));
      render(current, user);
      if (!api.running) {
        update(current === length - 1 ? 'ended' : 'ready');
        progress?.(1);
      } else draw();
    }
    function pause() {
      cancelAnimationFrame(frame);
      if (active === api) active = null;
      if (watch) watch.disconnect();
      if (api.running) update('paused');
    }
    function seek(index, user = true) {
      if (!Number.isInteger(index) || index < 0 || index >= length) return;
      pause();
      show(index, user);
    }
    function tick(now) {
      if (!api.running) return;
      elapsed += Math.max(0, Math.min(150, now - last)) * Number(speed.value);
      last = now;
      if (elapsed >= duration) {
        if (current + 1 === length) {
          pause();
          update('ended');
          progress?.(1);
          return;
        }
        show(current + 1, false);
      } else if (elapsed <= 2100) draw();
      frame = requestAnimationFrame(tick);
    }
    function start() {
      if (api.running || !tools.isConnected) return;
      stop();
      if (state === 'ended') show(0, false);
      active = api;
      update('running');
      onPlay?.();
      draw();
      if (watch) watch.observe(tools);
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    play.onclick = () => api.running ? pause() : start();
    back.onclick = () => seek(current - 1);
    next.onclick = () => seek(current + 1);
    range.oninput = () => seek(Number(range.value) - 1);
    tools.onkeydown = event => {
      if (event.target.tagName !== 'BUTTON' || event.altKey || event.metaKey || event.ctrlKey) return;
      const dest = {ArrowLeft:current - 1, ArrowRight:current + 1, Home:0, End:length - 1}[event.key];
      if (dest !== undefined) {
        event.preventDefault();
        seek(dest);
      }
    };
    tools.hidden = false;
    range.max = length;
    show(startAt, false);
    return api;
  }
  window.StoragePlayer = {mount, stop, get reduced() {return reduce.matches}};
})();
