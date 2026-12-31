// Run after a strict build. Requires Playwright, Chromium and Chinese fonts.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs/promises');
const root = path.resolve(__dirname, '..');
const file = path.join(root, 'docs/images/linux-stack');

(async () => {
  const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || undefined});
  try {
    const page = await browser.newPage({
      viewport:{width:1400,height:988}, locale:'zh-CN', reducedMotion:'reduce',
      deviceScaleFactor:2.5, colorScheme:'light'
    });
    page.setDefaultTimeout(6000);
    await page.goto(pathToFileURL(path.join(root,'site/linux/index.html')).href);
    await page.emulateMedia({media:'screen'});
    await page.evaluate(() => {
      const base = document.querySelector('link[rel=canonical]').href;
      const map = document.querySelector('.stack-map');
      map.querySelectorAll('a').forEach(a => { a.href = new URL(a.getAttribute('href'),base).href; });
      map.querySelectorAll('noscript,template').forEach(e => e.remove());
      document.body.replaceChildren(map);
      document.documentElement.className = '';
      document.title = 'Linux 存储栈架构总图 · 存储系统手册';
    });
    await page.addStyleTag({path:path.join(__dirname,'stack-sheet.css')});
    const check = await page.evaluate(async () => {
      await document.fonts.ready;
      const r = selector => document.querySelector(selector).getBoundingClientRect();
      return {
        width:document.documentElement.scrollWidth,
        bottom:r('.stack-foot').bottom, intro:r('.stack-panel').bottom,
        legend:r('.stack-key').bottom,
        overflow:[...document.querySelectorAll('.stack-node,.stack-print-index')].filter(e =>
          e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1
        ).map(e=>e.innerText)
      };
    });
    console.log(check);
    if (check.width > 1400 || check.bottom > 975 || check.overflow.length || check.intro > check.legend+20) {
      throw new Error('The reference sheet no longer fits its page. Check fonts and layout.');
    }
    const png = await page.screenshot();
    const pdf = await page.pdf({printBackground:true, preferCSSPageSize:true, tagged:true, outline:true});
    await fs.writeFile(file+'.png',png);
    await fs.writeFile(file+'.pdf',pdf);
    console.log('Wrote 3500 × 2470 PNG and A4 PDF.');
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
