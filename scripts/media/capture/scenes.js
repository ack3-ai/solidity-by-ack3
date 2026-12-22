// Scene scripts for the "Solidity by ack3" README / walkthrough media.
// Each scene drives the real extension in a stock-looking VS Code window and records it.
const rig = require('./rig');
const path = require('path');
const OUT = path.resolve(__dirname, '../clips');
const HERO = { width: 1080, height: 660 };          // window size in points; UI zoom 1 -> 900x550 CSS px
const BASE = { 'window.zoomLevel': 1 };
const SIDEBAR = 250;
// A plain shell for terminal captures: no user rc files, a prompt that shows only the folder, Wake on the PATH.
const TERM = {
  'terminal.integrated.profiles.osx': { zsh: { path: '/bin/zsh', args: ['-f'] } },
  'terminal.integrated.defaultProfile.osx': 'zsh',
  'terminal.integrated.env.osx': { PROMPT: '%1~ %# ', PATH: `${path.dirname(rig.WAKE)}:/usr/bin:/bin:/usr/sbin:/sbin` },
  'terminal.integrated.shellIntegration.enabled': false,
  'terminal.integrated.enablePersistentSessions': false,
  'terminal.integrated.gpuAcceleration': 'off',
  'terminal.integrated.cursorBlinking': false,
};

const sleep = (win, ms) => win.waitForTimeout(ms);
const rect = (win, sel) => win.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; }, sel);

async function click(win, p, ms = 650, opts = {}) {
  await rig.moveTo(win, p.x, p.y, ms);
  await sleep(win, 200);
  if (opts.meta) { await win.keyboard.down('Meta'); await win.mouse.move(p.x + 1, p.y); await sleep(win, 450); }
  await win.mouse.down(); await sleep(win, 60); await win.mouse.up();
  if (opts.meta) await win.keyboard.up('Meta');
}
async function setSidebarWidth(win, width) {
  const s = await rect(win, '.part.sidebar');
  if (!s || s.w < 20 || Math.abs(s.w - width) < 3) return;
  await win.mouse.move(s.right + 1, s.y + s.h / 2); await win.mouse.down();
  await win.mouse.move(s.x + width + 1, s.y + s.h / 2, { steps: 8 }); await win.mouse.up();
  await sleep(win, 400);
}
async function activity(win, label) {
  return win.evaluate(label => { const a = [...document.querySelectorAll('.activitybar .action-item')].find(e => (e.getAttribute('aria-label') || e.querySelector('a')?.getAttribute('aria-label') || '').includes(label)); const b = a?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; }, label);
}
async function showView(win, label, test) {
  const p = await activity(win, label);
  const txt = () => win.evaluate(() => document.querySelector('.part.sidebar')?.textContent || '');
  if (!test.test(await txt())) { await win.mouse.click(p.x, p.y); }
  for (let i = 0; i < 60 && !test.test(await txt()); i++) await sleep(win, 500);
  await sleep(win, 500);
}
const showExplorer = win => showView(win, 'Explorer', /vault-protocol/i);
const showSolidity = win => showView(win, 'Solidity', /High \(/);
async function collapsePane(win, title) {
  const p = await win.evaluate(title => { const h = [...document.querySelectorAll('.part.sidebar .pane-header')].find(h => h.textContent.includes(title)); if (!h || h.getAttribute('aria-expanded') !== 'true') return null; const b = h.getBoundingClientRect(); return { x: b.x + 60, y: b.y + b.height / 2 }; }, title);
  if (p) { await win.mouse.click(p.x, p.y); await sleep(win, 500); }
}
// The code lens entry `label` rendered directly above the editor line containing `text`.
async function lensAbove(win, text, label) {
  return win.evaluate(({ text, label }) => {
    const line = [...document.querySelectorAll('.view-lines .view-line')].find(l => l.textContent.replace(/\u00a0/g, ' ').includes(text));
    if (!line) return null;
    const y = line.getBoundingClientRect().top;
    const a = [...document.querySelectorAll('.codelens-decoration a')].find(a => { const b = a.getBoundingClientRect(); return b.width > 0 && b.bottom <= y + 2 && y - b.bottom < 26 && a.textContent.includes(label); });
    const b = a?.getBoundingClientRect();
    return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
  }, { text, label });
}
const squiggleOn = (win, text) => win.evaluate(text => {
  const line = [...document.querySelectorAll('.view-lines .view-line')].find(l => l.textContent.replace(/\u00a0/g, ' ').includes(text));
  if (!line) return null;
  const y = line.getBoundingClientRect().top;
  return [...document.querySelectorAll('.squiggly-error, .squiggly-warning')].some(s => Math.abs(s.getBoundingClientRect().top - y) < 4);
}, text);
async function scrollLineTo(win, text, offset) {
  const p = await rig.find(win, text, { root: '.view-lines' });
  const ed = await rect(win, '.monaco-editor .view-lines');
  await win.mouse.move(ed.x + ed.w / 2, ed.y + 120);
  await win.mouse.wheel(0, Math.round(p.top - ed.y - offset));
  await sleep(win, 500);
}
// Centre of a control inside the extension's graph webview, in window coordinates.
async function webviewControl(win, id) {
  for (const f of win.frames()) {
    if (!/vscode-webview/.test(f.url())) continue;
    const b = await f.evaluate(id => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id).catch(() => null);
    if (!b) continue;
    const box = await (await f.frameElement()).boundingBox();
    return { x: box.x + b.x, y: box.y + b.y };
  }
  return null;
}
// the block of editor lines from the one containing `a` to the one containing `b`
const linesRect = (win, a, b) => win.evaluate(({ a, b }) => {
  const ls = [...document.querySelectorAll('.monaco-editor .view-lines .view-line')]; const has = t => ls.find(l => l.textContent.replace(/\u00a0/g, ' ').includes(t));
  const A = has(a)?.getBoundingClientRect(), B = has(b)?.getBoundingClientRect(), E = document.querySelector('.monaco-editor .view-lines').getBoundingClientRect();
  return A && B ? { x: E.x - 40, y: A.top - 22, w: E.width + 40, h: B.bottom - A.top + 30 } : null;
}, { a, b });
const row = (win, text, nth = 0) => rig.find(win, text, { root: '.part.sidebar', nth });

// Open the working set a developer would have: a test, the staking vault, and `file` in front.
const panelOpen = win => win.evaluate(() => { const p = document.querySelector('.part.panel'); return !!p && p.getBoundingClientRect().height > 20; });
async function prep(win, file, size) {
  if (await panelOpen(win)) { await win.keyboard.press('Meta+J'); await sleep(win, 500); }
  await rig.command(win, 'View: Close All Editors');
  for (const f of ['test_vault.py', 'StakingVault.sol', 'Vault.sol'].filter(f => f !== file)) await rig.openFile(win, f);
  await rig.openFile(win, file);
  await rig.waitForWake(win);
  for (let i = 0; ; i++) {
    try { await win.waitForFunction(() => document.querySelectorAll('.codelens-decoration').length > 3, null, { timeout: 45000 }); break; }
    catch (e) { if (i > 1) throw e; await rig.command(win, 'Solidity: Restart Wake LSP Client'); }
  }
  await sleep(win, 3500);
  await showSolidity(win); await setSidebarWidth(win, SIDEBAR); await collapsePane(win, 'Compiler Errors');
  await showExplorer(win); await setSidebarWidth(win, SIDEBAR);
  const ed = await rect(win, '.monaco-editor .view-lines');
  await win.mouse.click(ed.x + ed.w - 40, ed.y + ed.h - 30);
}
async function run(name, size, settings, body) {
  const { app, win } = await rig.launch({ ...size, settings: { ...BASE, ...settings } });
  try { await body(win, `${OUT}/${name}`); await rig.shot(win, `${OUT}/${name}-last.png`); }
  finally { await app.close(); }
}
const park = (win, size) => rig.moveTo(win, size.width / 1.2 - 190, size.height / 1.2 - 110, 60);

const scenes = {
  // Real-time detection: moving the balance update below the external call makes Wake flag the reentrancy.
  heroDetect: () => run('heroDetect', HERO, {}, async (win, dir) => {
    await prep(win, 'Vault.sol');
    await rig.gotoLine(win, 42, 9);
    for (let i = 0; i < 3; i++) { await win.keyboard.press('Alt+ArrowUp'); await sleep(win, 250); }
    for (let i = 0; i < 40 && (await squiggleOn(win, 'msg.sender.call{value')) !== false; i++) await sleep(win, 500);
    await scrollLineTo(win, 'function withdrawEth', 60);
    await park(win, HERO); await sleep(win, 1500);
    const rec = await rig.record(win, dir);
    await sleep(win, 1300);
    for (let i = 0; i < 3; i++) { await win.keyboard.press('Alt+ArrowDown'); await sleep(win, 420); }
    rec.mark('moved');
    for (let i = 0; i < 40 && !(await squiggleOn(win, 'msg.sender.call{value')); i++) await sleep(win, 250);
    rec.mark('flagged');
    await sleep(win, 900);
    const p = await rig.find(win, 'msg.sender.call', { root: '.view-lines' });
    await rig.moveTo(win, p.x, p.y + 2, 700);
    await win.waitForSelector('.monaco-hover:not(.hidden) .hover-contents', { timeout: 8000 }).catch(() => {});
    rec.mark('hover');
    rec.rect('hover', await rect(win, '.monaco-hover:not(.hidden)'));
    rec.rect('code', await linesRect(win, 'function withdrawEth', 'emit Withdrawn'));
    await sleep(win, 3200);
    await rec.stop();
    await rig.command(win, 'File: Revert File');
  }),

  // Triage: the extension's view ranks every finding by impact; clicking one jumps to the code.
  heroTriage: () => run('heroTriage', HERO, {}, async (win, dir) => {
    await prep(win, 'Vault.sol');
    await setSidebarWidth(win, 330);                   // room for the finding titles, as you would drag it
    await rig.gotoLine(win, 31, 1);
    await scrollLineTo(win, 'function depositEth', 60);
    await park(win, HERO); await sleep(win, 1500);
    const rec = await rig.record(win, dir);
    await sleep(win, 900);
    await click(win, await activity(win, 'Solidity'), 800);
    await win.waitForFunction(() => /High \(/.test(document.querySelector('.part.sidebar')?.textContent || ''), null, { timeout: 30000 });
    rec.mark('view');
    { const sb = await rect(win, '.part.sidebar'); rec.rect('side', { x: 0, y: sb.y, w: sb.right + 300, h: sb.h }); }
    await sleep(win, 1300);
    let p = await row(win, 'L39: Possible reentrancy');
    await click(win, p, 600);
    rec.mark('jump1');
    await sleep(win, 1500);
    const tw = await win.evaluate(y => { const r = [...document.querySelectorAll('.part.sidebar .monaco-list-row')].find(r => { const b = r.getBoundingClientRect(); return y > b.top && y < b.bottom; }); const t = r?.querySelector('.monaco-tl-twistie')?.getBoundingClientRect(); return t ? { x: t.x + t.width / 2 + 3, y: t.y + t.height / 2 } : null; }, p.y);
    if (tw) { await click(win, tw, 350); rec.mark('expand'); await sleep(win, 1300); }
    p = await row(win, 'L47: Unchecked return value');
    await click(win, p, 600);
    rec.mark('jump2');
    await sleep(win, 2200);
    await rec.stop();
    await rig.hideCursor(win); await sleep(win, 300); await rig.shot(win, `${dir}/still.png`);   // for the walkthrough card
    // leave the tree the way a fresh session finds it
    const again = await row(win, 'L39: Possible reentrancy');
    if (tw && again) { await win.mouse.click(tw.x, again.y); }
    await showExplorer(win); await setSidebarWidth(win, SIDEBAR);
  }),

  // Navigation: cmd-click to the definition in another file, then list every reference.
  heroNavigate: () => run('heroNavigate', HERO, {}, async (win, dir) => {
    await prep(win, 'StakingVault.sol');
    await rig.gotoLine(win, 31);
    await scrollLineTo(win, 'function claim', 90);
    await park(win, HERO); await sleep(win, 1500);
    const rec = await rig.record(win, dir);
    await sleep(win, 900);
    const p = await rig.find(win, '_burnShares', { root: '.view-lines' });
    await click(win, p, 800, { meta: true });
    await win.waitForFunction(() => /_burnShares\(address/.test(document.querySelector('.breadcrumbs-below-tabs, .breadcrumbs-control')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
    rec.mark('definition');
    await sleep(win, 1700);
    const lens = await lensAbove(win, 'function _burnShares', 'reference');
    await click(win, lens, 700);
    await win.waitForSelector('.zone-widget .ref-tree .monaco-list-row', { timeout: 10000 }).catch(() => {});
    rec.mark('references');
    await sleep(win, 500);
    rec.rect('peek', await rect(win, '.zone-widget'));
    await sleep(win, 2800);
    await rec.stop();
    await rig.hideCursor(win); await sleep(win, 300); await rig.shot(win, `${dir}/still.png`);   // for the walkthrough card
    await win.keyboard.press('Escape');
  }),

  // Walkthrough: a real `wake test` run in the integrated terminal, docked where people keep it.
  walkTest: () => run('walkTest', HERO, TERM, async (win, dir) => {
    await prep(win, 'Vault.sol');
    await rig.openFile(win, 'test_vault_fuzz.py');
    await rig.gotoLine(win, 1);
    await rig.command(win, 'Terminal: Kill All Terminals'); await sleep(win, 600);
    await rig.command(win, 'Terminal: Create New Terminal');
    await win.waitForSelector('.part.panel .xterm', { timeout: 20000 });
    await sleep(win, 1500);
    // give the run room: drag the panel's top edge up, as you would before a test run
    const panel = await rect(win, '.part.panel');
    await win.mouse.move(panel.x + panel.w / 2, panel.y + 1); await win.mouse.down();
    await win.mouse.move(panel.x + panel.w / 2, 190, { steps: 12 }); await win.mouse.up();
    await sleep(win, 800);
    const term = await rect(win, '.part.panel .xterm');
    await win.mouse.click(term.x + term.w / 2, term.y + term.h / 2); await sleep(win, 400);
    await win.keyboard.type('clear'); await win.keyboard.press('Enter');
    await rig.moveTo(win, 700, 120, 60); await sleep(win, 1200);
    const fs = require('fs');
    const rec = await rig.record(win, dir);
    await sleep(win, 900);
    for (const ch of 'wake test') { await win.keyboard.type(ch); await sleep(win, ch === ' ' ? 190 : 70 + Math.random() * 90); }
    rec.mark('typed');
    await sleep(win, 450);
    await win.keyboard.press('Enter');
    rec.mark('enter');
    await win.waitForFunction(() => /\d+ passed in/.test([...document.querySelectorAll('.part.panel .xterm-rows')].pop()?.textContent || ''), null, { timeout: 60000 });
    rec.mark('passed');
    rec.rect('panel', await rect(win, '.part.panel'));
    await sleep(win, 3500);
    await rec.stop();
    const r = await rect(win, '.part.panel'); const vw = await win.evaluate(() => innerWidth);
    fs.writeFileSync(`${dir}/meta.json`, JSON.stringify({ panel: r, viewport: vw }));
    await rig.command(win, 'Terminal: Kill All Terminals');
    if (await panelOpen(win)) await win.keyboard.press('Meta+J');
  }),

  // Graphs: close the side bar for room, open a function's control flow graph beside the code, fit it.
  heroGraph: () => run('heroGraph', HERO, {}, async (win, dir) => {
    await prep(win, 'Vault.sol');
    await rig.gotoLine(win, 36);
    await scrollLineTo(win, 'function withdrawEth', 100);
    await win.keyboard.press('Meta+B'); await sleep(win, 800);
    await scrollLineTo(win, 'function withdrawEth', 100);
    await park(win, HERO); await sleep(win, 1500);
    const rec = await rig.record(win, dir);
    await sleep(win, 900);
    const lens = await lensAbove(win, 'function withdrawEth', 'Control flow graph');
    await click(win, lens, 800);
    let fit = null;
    for (let i = 0; i < 40 && !fit; i++) { await sleep(win, 250); fit = await webviewControl(win, 'fitToWidth'); }
    rec.mark('graph');
    await sleep(win, 500);
    await click(win, fit, 500);
    rec.mark('fit');
    await sleep(win, 600);
    { const g = await win.evaluate(() => { const e = [...document.querySelectorAll('.editor-group-container')].pop().getBoundingClientRect(); return { x: e.x, y: e.y, w: e.width, h: e.height }; }); rec.rect('graph', g); }
    await sleep(win, 3200);
    await rec.stop();
    await rig.hideCursor(win); await sleep(win, 300); await rig.shot(win, `${dir}/still.png`);   // for the walkthrough card
    await rig.command(win, 'View: Close Editor');
    await win.keyboard.press('Meta+B');
  }),
};

if (require.main === module) (async () => {
  for (const name of process.argv.slice(2)) { console.log('scene', name); await scenes[name](); }
})().catch(e => { console.error(e); process.exit(1); });
module.exports = { TERM, scenes, run, prep, click, activity, showExplorer, showSolidity, setSidebarWidth, collapsePane, lensAbove, row, rect, sleep, scrollLineTo, park, HERO, BASE, OUT };
