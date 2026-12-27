// Saves Daisy's portrait. Usage: node tools/icon/render.cjs out.png ["flat&tilt=0.1"]  (needs Playwright and `npm start`)
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [out, query = ''] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(e.stack));
  page.on('console', (m) => m.type() === 'error' && console.log(m.text()));
  await page.goto(`http://localhost:${process.env.PORT || 8080}/tools/icon/portrait.html?${query}`);
  await page.waitForFunction('window.ready', { timeout: 60000 });
  const url = await page.evaluate(() => document.querySelector('canvas').toDataURL());
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
