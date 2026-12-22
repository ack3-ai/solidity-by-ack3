// Walkthrough stills: a real capture framed as an ack3 card (soft card, heavy top rule, mono spec header).
// usage: node cards.js            (reads ../clips, writes ../out/cards/*.png at 2x)
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright-core');
const ROOT = path.resolve(__dirname, '..'), CLIPS = path.join(ROOT, 'clips'), OUT = path.join(ROOT, 'out/cards'), FONTS = path.join(ROOT, 'fonts');
const b64 = f => fs.readFileSync(f).toString('base64');
const font = (fam, w, f) => `@font-face{font-family:"${fam}";font-weight:${w};src:url(data:font/woff2;base64,${b64(path.join(FONTS, f + '.woff2'))})}`;
const WAKE = fs.readFileSync(path.join(ROOT, 'icon/wake-paths.txt'), 'utf8').trim().split('\n').map(d => `<path d="${d}"/>`).join('');
function chromePath() {
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dir = fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort().pop();
  const app = path.join(base, dir, 'chrome-mac-arm64'); const b = fs.readdirSync(app).find(d => d.endsWith('.app'));
  const mac = path.join(app, b, 'Contents/MacOS'); return path.join(mac, fs.readdirSync(mac)[0]);
}
const CSS = `${font('Space Mono', 400, 'space-mono-400')}${font('Space Grotesk', 700, 'space-grotesk-700')}
  body{margin:0;background:transparent}
  #card{width:640px;box-sizing:border-box;background:#17181C;border:1px solid #2A2B31;border-top:2px solid #EDEDEF;border-radius:14px;overflow:hidden}
  .head{display:flex;justify-content:space-between;align-items:center;padding:11px 16px 10px;font:400 12px "Space Mono";letter-spacing:.02em;color:#EDEDEF}
  .head .tag{color:rgba(237,237,239,.62);text-transform:uppercase;letter-spacing:.08em}
  .inset{background:#0A0B0E;border-top:1px solid #2A2B31;overflow:hidden;position:relative}
  .inset img{display:block;position:absolute}`;
// a crop of one recorded frame; the rect is in window CSS px
function still({ clip, rect, left, tag }) {
  const d = JSON.parse(fs.readFileSync(path.join(CLIPS, clip, 'frames.json')));
  const f = 'still.png', r = typeof rect === 'function' ? rect(d.rects) : rect, s = 638 / r.w;
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style><div id="card"><div class="head"><span>${left}</span><span class="tag">${tag}</span></div>
  <div class="inset" style="height:${Math.round(r.h * s)}px"><img src="data:image/png;base64,${b64(path.join(CLIPS, clip, f))}" style="width:${d.viewport.w * s}px;left:${-r.x * s}px;top:${-r.y * s}px"></div></div>`;
}
const banner = () => `<!doctype html><meta charset="utf-8"><style>${CSS}
  .inset{height:190px;display:flex;align-items:center;justify-content:center}</style><div id="card"><div class="head"><span>eth-wake</span><span class="tag">Wake 5</span></div>
  <div class="inset"><svg viewBox="30 71 196 114" width="236" fill="#EDEDEF">${WAKE}</svg></div></div>`;
const CARDS = {
  detectors: () => still({ clip: 'heroTriage', rect: r => ({ x: 0, y: 35, w: 692, h: 400 }), left: 'contracts/Vault.sol', tag: 'Wake detections' }),
  lsp: () => still({ clip: 'heroNavigate', rect: r => ({ x: r.peek.x, y: r.peek.y - 46, w: r.peek.w - 6, h: r.peek.h + 40 }), left: 'contracts/Vault.sol', tag: 'References' }),
  graphs: () => still({ clip: 'heroGraph', rect: r => ({ x: r.graph.x, y: r.graph.y, w: r.graph.w, h: 262 }), left: 'Vault.withdrawEth(uint256)', tag: 'Control flow graph' }),
  'wake-banner': banner,
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: chromePath() });
  const page = await browser.newPage({ viewport: { width: 700, height: 600 }, deviceScaleFactor: 2 });
  for (const [name, html] of Object.entries(CARDS)) {
    await page.setContent(html()); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(200);
    await page.locator('#card').screenshot({ path: path.join(OUT, name + '.png'), omitBackground: true });
    console.log(name, (fs.statSync(path.join(OUT, name + '.png')).size / 1e3).toFixed(0) + ' KB');
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
