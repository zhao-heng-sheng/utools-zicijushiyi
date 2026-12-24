const { chromium } = require('playwright-core');
const path = require('path');
const {pathToFileURL} = require('url');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 256, height: 256 }, deviceScaleFactor: 1 });
  const svg = path.resolve(__dirname, '..', 'assets', 'logo.svg');
  await page.setContent('<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>' + require('fs').readFileSync(svg, 'utf8'));
  await page.screenshot({ path: path.resolve(__dirname, '..', 'plugin', 'logo.png'), omitBackground: true });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });