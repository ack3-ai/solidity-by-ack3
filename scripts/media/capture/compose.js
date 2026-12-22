// Assemble recorded clips into a captioned GIF.
// usage: node compose.js <production>   (productions are defined at the bottom)
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const ROOT = path.resolve(__dirname, '..');
const CLIPS = path.join(ROOT, 'clips'), OUT = path.join(ROOT, 'out'), TMP = path.join(ROOT, 'tmp');
const FONTS = path.join(ROOT, 'fonts');
const ff = args => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });

function chromePath() {
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dir = fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort().pop();
  const app = path.join(base, dir, 'chrome-mac-arm64'); const b = fs.readdirSync(app).find(d => d.endsWith('.app'));
  const mac = path.join(app, b, 'Contents/MacOS'); return path.join(mac, fs.readdirSync(mac)[0]);
}
const b64 = f => fs.readFileSync(f).toString('base64');
const fontCss = () => [['Space Grotesk', 500, 'space-grotesk-500'], ['Space Grotesk', 700, 'space-grotesk-700'], ['Space Mono', 400, 'space-mono-400'], ['Space Mono', 700, 'space-mono-700']]
  .map(([fam, w, f]) => `@font-face{font-family:"${fam}";font-weight:${w};src:url(data:font/woff2;base64,${b64(path.join(FONTS, f + '.woff2'))})}`).join('');

// The caption band: a spec header in the ack3 register (heavy off-white rule, mono metadata left and
// right, one bold line). The register carries the affiliation; no logo is placed.
function bandHtml(p, scene, i) {
  const steps = p.scenes.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
  return `<!doctype html><meta charset="utf-8"><style>${fontCss()}
  body{margin:0;background:#0E0F12}
  #band{width:${p.width}px;height:${p.band}px;box-sizing:border-box;border-top:3px solid #EDEDEF;background:#0E0F12;display:flex;align-items:center;gap:18px;padding:0 22px;color:#EDEDEF}
  .n{font:400 14px "Space Mono";letter-spacing:.08em;color:rgba(237,237,239,.62);white-space:nowrap;text-transform:uppercase}
  .t{font:700 26px "Space Grotesk";letter-spacing:-.025em;white-space:nowrap}
  .steps{display:flex;gap:7px}.steps i{width:30px;height:6px;background:#3A3B43}.steps i.on{background:#00FFFF}
  .sp{flex:1}
  </style><div id="band"><span class="n">${scene.n} / ${scene.label}</span><span class="t">${scene.title}</span><span class="sp"></span><span class="steps">${steps}</span></div>`;
}
// macOS window buttons, which a screen capture of the web contents does not include.
const lightsHtml = h => `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:transparent}#l{width:76px;height:${h}px;position:relative}
  #l i{position:absolute;top:${h / 2 - 6}px;width:12px;height:12px;border-radius:50%}</style><div id="l"><i style="left:14px;background:#FF5F57"></i><i style="left:34px;background:#FEBC2E"></i><i style="left:54px;background:#28C840"></i></div>`;

async function render(page, html, sel, file) { await page.setContent(html); await page.evaluate(() => document.fonts.ready); await page.locator(sel).screenshot({ path: file, omitBackground: true }); }

function concatList(clip, from, to, speed, file) {
  const d = JSON.parse(fs.readFileSync(path.join(CLIPS, clip, 'frames.json')));
  const T = v => typeof v === 'function' ? v(d.marks) : v;
  const t0 = T(from), t1 = T(to);       // a still ending is held: the recorder only writes frames when pixels change
  let fr = d.frames.filter(f => f.t <= t1); let s = 0; while (s + 1 < fr.length && fr[s + 1].t <= t0) s++; fr = fr.slice(s);
  const lines = [];
  fr.forEach((f, k) => { const a = Math.max(f.t, t0), b = k + 1 < fr.length ? fr[k + 1].t : t1; lines.push(`file '${path.join(CLIPS, clip, f.name)}'`, `duration ${((b - a) / speed).toFixed(4)}`); });
  lines.push(`file '${path.join(CLIPS, clip, fr[fr.length - 1].name)}'`);
  fs.writeFileSync(file, lines.join('\n') + '\n');
  return (t1 - t0) / speed;
}

// Push-ins: each keyframe eases the view toward a recorded region. Built as ffmpeg zoompan
// expressions in output time; the zoom and its centre are sums of eased steps from the full window.
function zoomExprs(scene, d, t0, speed) {
  const T = v => typeof v === 'function' ? v(d.marks) : v;
  const VW = d.viewport.w, VH = d.viewport.h;
  let prev = { z: 1, cx: 0.5, cy: 0.5 }; const terms = { z: ['1'], cx: ['0.5'], cy: ['0.5'] };
  for (const k of scene.zoom || []) {
    let to = { z: 1, cx: 0.5, cy: 0.5 };
    if (k.rect) {
      const r = k.rect(d.rects, { w: VW, h: VH }); const pad = k.pad ?? 24;
      const x0 = Math.max(0, r.x - pad), y0 = Math.max(0, r.y - pad), x1 = Math.min(VW, r.x + r.w + pad), y1 = Math.min(VH, r.y + r.h + pad);
      const z = Math.max(1, Math.min(k.max || 1.8, VW / (x1 - x0), VH / (y1 - y0)));
      const half = { w: VW / z / 2, h: VH / z / 2 };
      to = { z, cx: Math.min(VW - half.w, Math.max(half.w, (x0 + x1) / 2)) / VW, cy: Math.min(VH - half.h, Math.max(half.h, k.top ? y0 + half.h : (y0 + y1) / 2)) / VH };
    }
    const a = ((T(k.at) - t0) / speed).toFixed(3), dur = (k.dur || 0.8).toFixed(3);
    const e = `(pow(clip((it-${a})/${dur},0,1),2)*(3-2*clip((it-${a})/${dur},0,1)))`;
    for (const key of ['z', 'cx', 'cy']) if (Math.abs(to[key] - prev[key]) > 1e-4) terms[key].push(`${(to[key] - prev[key]).toFixed(5)}*${e}`);
    prev = to;
  }
  const z = terms.z.join('+'), cx = terms.cx.join('+'), cy = terms.cy.join('+');
  return { z, x: `clip((${cx})*iw-iw/zoom/2,0,iw-iw/zoom)`, y: `clip((${cy})*ih-ih/zoom/2,0,ih-ih/zoom)` };
}

async function build(p) {
  fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: chromePath() });
  const page = await browser.newPage({ viewport: { width: p.width, height: 200 }, deviceScaleFactor: 1 });
  let n = 0, total = 0, H = 0;
  for (const [i, s] of p.scenes.entries()) {
    const d = JSON.parse(fs.readFileSync(path.join(CLIPS, s.clip, 'frames.json')));
    const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(CLIPS, s.clip, d.frames[0].name)]).toString().trim().split(',').map(Number);
    const [SW, SH] = probe; const k = SW / d.viewport.w;                  // source px per CSS px
    // optional fixed crop of the window (CSS px), e.g. just the terminal panel
    const c = s.crop ? s.crop(d.rects) : { x: 0, y: 0, w: d.viewport.w, h: d.viewport.h };
    const cw = 2 * Math.round(c.w * k / 2), ch = 2 * Math.round(c.h * k / 2);
    const winH = 2 * Math.round(p.width * ch / cw / 2); H = winH + (p.band || 0);
    const list = path.join(TMP, `s${i}.txt`); const t0 = typeof s.from === 'function' ? s.from(d.marks) : s.from;
    const dur = concatList(s.clip, s.from, s.to, s.speed || 1, list); total += dur;
    const ins = ['-f', 'concat', '-safe', '0', '-i', list]; let idx = 1, chain = `[0]fps=${p.fps},format=rgb24[c0]`, last = 'c0';
    if (p.lights && !s.crop) {
      const lp = await browser.newPage({ viewport: { width: 200, height: 100 }, deviceScaleFactor: k });
      await render(lp, lightsHtml(p.lights), '#l', path.join(TMP, `lights${i}.png`)); await lp.close();
      ins.push('-i', path.join(TMP, `lights${i}.png`)); chain += `;[${last}][${idx}]overlay=0:0[l0]`; last = 'l0'; idx++;
    }
    if (s.crop) { chain += `;[${last}]crop=${cw}:${ch}:${Math.round(c.x * k)}:${Math.round(c.y * k)}[cr]`; last = 'cr'; }
    if (s.zoom) { const z = zoomExprs(s, d, t0, s.speed || 1); chain += `;[${last}]zoompan=z='${z.z}':x='${z.x}':y='${z.y}':d=1:s=${cw}x${ch}:fps=${p.fps}[zz]`; last = 'zz'; }
    chain += `;[${last}]scale=${p.width}:${winH}:flags=lanczos${p.band ? `,pad=${p.width}:${H}:0:${p.band}:color=0x0E0F12` : ''}[v0]`; last = 'v0';
    if (p.band) { await render(page, bandHtml(p, s, i), '#band', path.join(TMP, `band${i}.png`)); ins.push('-i', path.join(TMP, `band${i}.png`)); chain += `;[${last}][${idx}]overlay=0:0[vb]`; last = 'vb'; idx++; }
    ff([...ins, '-filter_complex', chain, '-map', `[${last}]`, '-t', dur.toFixed(3), '-start_number', String(n), path.join(TMP, 'f%05d.png')]);
    n = fs.readdirSync(TMP).filter(f => /^f\d+\.png$/.test(f)).length;
    console.log(`scene ${i} ${s.clip}: ${dur.toFixed(2)}s -> ${n} frames`);
  }
  await browser.close();
  const gif = path.join(OUT, p.name + '.gif');
  ff(['-framerate', String(p.fps), '-i', path.join(TMP, 'f%05d.png'), '-filter_complex', `split[a][b];[a]palettegen=max_colors=${p.colors || 128}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, '-loop', '0', gif]);
  ff(['-framerate', String(p.fps), '-i', path.join(TMP, 'f%05d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', path.join(OUT, p.name + '.mp4')]);
  fs.copyFileSync(path.join(TMP, 'f00000.png'), path.join(OUT, p.name + '-first.png'));
  console.log(`${p.name}: ${total.toFixed(1)}s, ${(fs.statSync(gif).size / 1e6).toFixed(2)} MB, ${p.width}x${H}`);
}

const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
const P = {
  // README hero. Every scene opens on the whole window, then pushes in on the part that carries the claim.
  hero: { name: 'solidity_by_ack3', width: 920, fps: 12.5, band: 56, lights: 35, scenes: [
    { clip: 'heroDetect', n: '01', label: 'DETECT', title: 'Vulnerabilities flagged as you type', from: 0.7, to: m => m.hover + 2.8,
      zoom: [{ at: m => m.moved - 0.1, rect: r => ({ x: Math.min(r.code.x, r.hover.x) - 14, y: 35, w: 900, h: 390 }), pad: 0, top: true, max: 1.6, dur: 0.6 }] },
    { clip: 'heroTriage', n: '02', label: 'TRIAGE', title: 'Every finding, ranked by impact', from: 1.4, to: m => m.jump2 + 2.0, speed: 1.35,
      zoom: [{ at: m => m.view - 0.2, rect: r => ({ ...r.side, h: 392 }), pad: 0, top: true, dur: 0.6 }] },
    { clip: 'heroNavigate', n: '03', label: 'NAVIGATE', title: 'Jump to definitions and references', from: 1.0, to: m => m.references + 2.6, speed: 1.15,
      zoom: [{ at: m => m.references + 0.2, rect: r => r.peek, pad: 18, max: 1.5, dur: 0.6 }] },
    { clip: 'heroGraph', n: '04', label: 'VISUALIZE', title: 'Control flow, one click from the code', from: 0.5, to: m => m.fit + 3.4, speed: 1.2,
      zoom: [{ at: m => m.fit + 0.5, rect: r => ({ ...r.graph, h: 270 }), pad: 10, top: true, max: 1.9, dur: 0.6 }] },
  ] },
  // README feature clips: the same recordings, cropped to the part of the window each section is about.
  detectors: { name: '2-realtime-detectors', width: 800, fps: 12.5, colors: 96, scenes: [
    { clip: 'heroDetect', from: 0.7, to: m => m.hover + 2.8, crop: r => ({ x: Math.min(r.code.x, r.hover.x) - 14, y: 35, w: 900 - Math.min(r.code.x, r.hover.x) + 14, h: 380 }) }] },
  sidebar: { name: '3-sidebar-overview', width: 800, fps: 12.5, colors: 96, scenes: [
    { clip: 'heroTriage', from: 1.4, to: m => m.jump2 + 2.0, speed: 1.2, crop: r => ({ ...r.side, h: 410 }) }] },
  definition: { name: 'go_to_definition', width: 800, fps: 12.5, colors: 96, scenes: [
    { clip: 'heroNavigate', from: 1.0, to: m => m.definition + 1.6, crop: r => ({ x: r.peek.x - 2, y: 35, w: 900 - r.peek.x + 2, h: 400 }) }] },
  references: { name: 'references', width: 800, fps: 12.5, colors: 96, scenes: [
    { clip: 'heroNavigate', from: m => m.definition + 0.6, to: m => m.references + 2.6, crop: r => ({ x: r.peek.x - 2, y: 35, w: 900 - r.peek.x + 2, h: 440 }) }] },
  graph: { name: 'graph', width: 880, fps: 12.5, colors: 96, scenes: [
    { clip: 'heroGraph', from: 0.5, to: m => m.fit + 3.4, crop: r => ({ x: 0, y: 35, w: 900, h: 400 }) }] },
  // Walkthrough: the terminal panel alone, a real `wake test` run.
  walkTest: { name: 'demo', width: 800, fps: 12.5, colors: 64, scenes: [
    { clip: 'walkTest', from: 0.4, to: m => m.passed + 3.2, crop: r => r.panel },
  ] },
};
if (require.main === module) (async () => { for (const n of process.argv.slice(2)) await build(P[n]); })().catch(e => { console.error(e); process.exit(1); });
module.exports = { build, P };
