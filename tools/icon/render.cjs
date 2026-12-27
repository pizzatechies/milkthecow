// Photographs Daisy for tools/icons.py. Needs the game being served (npm start) and Playwright.
//   node tools/icon/render.cjs <http address of the game> <out.png> "w=1024&suns=12&skies=40&..."
const { chromium } = require('playwright');
const { writeFileSync } = require('node:fs');
(async () => {
  const [, , site, out, ask = ''] = process.argv;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  page.on('pageerror', (e) => console.log('error', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)));
  await page.goto(`${site}/tools/icon/portrait.html?${ask}`);
  await page.waitForFunction('window.ready', { timeout: 30000 });
  const steps = await page.evaluate('steps'), from = Date.now();
  for (let i = 0; i < steps; i++) await page.evaluate((k) => step(k), i);
  writeFileSync(out, Buffer.from((await page.evaluate('develop()')).split(',')[1], 'base64'));
  console.log(out, steps, 'lights', Math.round((Date.now() - from) / 1000), 's');
  await browser.close();
})().catch((e) => { console.log(e.message); process.exit(1); });
