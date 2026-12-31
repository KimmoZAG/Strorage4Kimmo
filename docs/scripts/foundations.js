/* Small examples for the first reading. No hardware or network measurements. */
(() => {
  const hardware = document.querySelector('.load-picture');
  if (hardware) {
    const options = [...hardware.querySelectorAll('[data-size]')];
    const sample = hardware.querySelector('.load-sketch');
    const label = hardware.querySelector('.load-result');
    function show(selected) {
      const kib = Number(selected.dataset.size);
      const sampleCount = 1024 / kib;
      const across = Math.sqrt(sampleCount);
      sample.style.setProperty('--across', across);
      [...sample.children].forEach((cell, index) => {cell.hidden = index >= sampleCount});
      for (const button of options) button.setAttribute('aria-pressed', String(button === selected));
      label.querySelector('strong').textContent = (1024 * sampleCount).toLocaleString('zh-CN') + ' 次';
      label.querySelector('span').textContent = '每次读 ' + selected.textContent + '，图中这段' +
        (sampleCount === 1 ? '一次就能拿完。' : '需要 ' + sampleCount + ' 次。');
    }
    options.forEach(button => {button.onclick = () => show(button)});
    show(options[0]);
  }

  const release = document.querySelector('.release-picture');
  if (release) {
    const files = [...release.querySelectorAll('.release-pack:last-child i')];
    const result = release.querySelector('.release-results');
    const states = [
      [0, '昨天的版本仍在用', '新版目录为空', '第 29 版 · 完整', '昨天的四份都还在。今天的内容会用新的名字来写。'],
      [2, '新版只传了两份', '第 30 版 · 缺两份', '第 29 版 · 完整', '直接扫描可能拿到半批。旧清单仍然有效，按它读取可以用完整的第 29 版。'],
      [4, '四份都到了，还没检查', '第 30 版 · 四份', '第 29 版 · 完整', '看得到四份不能说明检查通过。此时发布者停机，旧版仍然能用。'],
      [4, '检查通过，写好新清单', '第 30 版 · 四份', '第 29 版 · 完整', '新版清单已经存在，当前版本号还没变。新启动的任务仍拿到第 29 版。'],
      [4, '切换当前版本号', '第 30 版 · 四份', '第 30 版 · 完整', '新任务现在可以用第 30 版。已经在运行的任务仍拿着开工时的旧清单。']
    ];
    window.StoragePlayer.mount(release.querySelector('.flow-tools'), {
      length:states.length, duration:4600,
      render(index) {
        const [count, title, scan, published, why] = states[index];
        files.forEach((file,i) => file.classList.toggle('present',i < count));
        result.querySelector('strong').textContent = title;
        const values = result.querySelectorAll('b');
        values[0].textContent = scan;
        values[1].textContent = published;
        result.querySelector('p').textContent = why;
        release.dataset.phase = index;
      }
    });
  }
})();
