// Capture rig: drives a real, isolated VS Code with the packaged extension and records frames.
const { _electron: electron } = require('playwright-core');
const fs = require('fs');
const path = require('path');

// An isolated VS Code profile (user data + extensions). Keep the path short: VS Code puts a socket under it.
const V = process.env.S4V_VSC || '/tmp/s4v-vsc';
// The wake executable the captured extension should use (a venv with eth-wake installed).
const WAKE = process.env.S4V_WAKE || 'wake';
const PROJECT = process.env.S4V_PROJECT || path.join(require('os').homedir(), 'vault-protocol');

const BASE_SETTINGS = {
  // A normal developer setup: stock theme and layout, only first-run noise switched off.
  'workbench.colorTheme': 'Default Dark Modern',
  'workbench.startupEditor': 'none',
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'extensions.autoUpdate': false,
  'extensions.ignoreRecommendations': true,
  'editor.minimap.enabled': false,
  'editor.fontSize': 13,
  'chat.disableAIFeatures': true,
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'git.openRepositoryInParentFolders': 'never',
  'git.autofetch': false,
  'window.restoreWindows': 'none',
  'editor.stickyScroll.enabled': false,
  'editor.hover.delay': 250,
  'files.autoSave': 'off',
  'files.exclude': { '**/.wake': true, '**/__pycache__': true, '**/.pytest_cache': true },
  'explorer.compactFolders': false,
  'workbench.tips.enabled': false,
  'terminal.integrated.fontSize': 12,
  'Tools-for-Solidity.Wake.pathToExecutable': WAKE,
};

async function launch({ width = 960, height = 540, settings = {}, project = PROJECT } = {}) {
  fs.mkdirSync(`${V}/udd/User`, { recursive: true });
  fs.writeFileSync(`${V}/udd/User/settings.json`, JSON.stringify({ ...BASE_SETTINGS, ...settings }, null, 2));
  const app = await electron.launch({
    executablePath: '/Applications/Visual Studio Code.app/Contents/MacOS/Code',
    args: [`--user-data-dir=${V}/udd`, `--extensions-dir=${V}/ext`, '--disable-workspace-trust',
      '--skip-welcome', '--skip-release-notes', '--disable-telemetry', '--force-device-scale-factor=2',
      '--new-window', project],
    timeout: 60000,
  });
  const win = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, s) => { const w = BrowserWindow.getAllWindows()[0]; w.setContentSize(s.width, s.height); w.center(); }, { width, height });
  await win.waitForSelector('.monaco-workbench', { timeout: 60000 });
  await win.waitForTimeout(1500);
  await installCursor(win);
  return { app, win };
}

// Synthetic pointer so recorded frames show where the mouse is (screencasts carry no OS cursor).
async function installCursor(win) {
  await win.evaluate(() => {
    if (document.getElementById('__cur')) return;
    const c = document.createElement('div');
    c.id = '__cur';
    const svg = 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="26" viewBox="0 0 20 26"><path d="M2 1.5v19.2l4.9-4.6 3.4 8 3.1-1.3-3.4-7.9h6.9z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>');
    Object.assign(c.style, { position: 'fixed', left: '-40px', top: '-40px', width: '20px', height: '26px',
      zIndex: 2147483647, pointerEvents: 'none', backgroundImage: `url("${svg}")`, backgroundSize: '20px 26px' });
    document.body.appendChild(c);
    window.addEventListener('mousemove', e => { c.style.left = (e.clientX - 2) + 'px'; c.style.top = (e.clientY - 1) + 'px'; }, true);
  });
}
async function hideCursor(win) { await win.evaluate(() => { const c = document.getElementById('__cur'); if (c) { c.style.left = '-40px'; c.style.top = '-40px'; } }); }

let mouse = { x: 480, y: 300 };
async function moveTo(win, x, y, ms = 600) {
  const steps = Math.max(2, Math.round(ms / 16));
  const { x: x0, y: y0 } = mouse;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps; const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await win.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e);
    await win.waitForTimeout(ms / steps);
  }
  mouse = { x, y };
}

// Locate visible text; matches across the token spans Monaco splits a line into.
async function find(win, text, { root = 'body', nth = 0, unit = '.view-line, .monaco-list-row, .codelens-decoration, a, .action-label, .monaco-hover' } = {}) {
  return win.evaluate(({ text, root, nth, unit }) => {
    const hits = [];
    for (const r of document.querySelectorAll(root)) {
      const units = r.matches(unit) ? [r] : [...r.querySelectorAll(unit)];
      for (const u of units) {
        const full = u.textContent.replace(/\u00a0/g, ' ');
        const at = full.indexOf(text);
        if (at < 0) continue;
        if ([...u.querySelectorAll(unit)].some(c => c.textContent.replace(/\u00a0/g, ' ').includes(text))) continue; // prefer the innermost unit
        const tw = document.createTreeWalker(u, NodeFilter.SHOW_TEXT);
        let n, off = 0; const range = document.createRange(); let started = false;
        while ((n = tw.nextNode())) {
          const len = n.textContent.length;
          if (!started && at < off + len) { range.setStart(n, at - off); started = true; }
          if (started && at + text.length <= off + len) { range.setEnd(n, at + text.length - off); break; }
          off += len;
        }
        const b = range.getBoundingClientRect();
        if (b.width > 0 && b.height > 0) hits.push({ x: b.x + b.width / 2, y: b.y + b.height / 2, left: b.x, top: b.y, w: b.width, h: b.height });
      }
    }
    return hits[nth] || null;
  }, { text, root, nth, unit });
}

async function command(win, name) {
  await win.keyboard.press('F1');
  await win.waitForTimeout(350);
  await win.keyboard.type(name, { delay: 8 });
  await win.waitForTimeout(450);
  await win.keyboard.press('Enter');
  await win.waitForTimeout(400);
}
async function openFile(win, name) {
  await win.keyboard.press('Meta+P');
  await win.waitForTimeout(350);
  await win.keyboard.type(name, { delay: 8 });
  await win.waitForTimeout(500);
  await win.keyboard.press('Enter');
  await win.waitForTimeout(700);
}
async function gotoLine(win, line, col = 1) {
  await win.keyboard.press('Control+G');
  await win.waitForTimeout(300);
  await win.keyboard.type(`${line}:${col}`);
  await win.keyboard.press('Enter');
  await win.waitForTimeout(350);
}

// Records every painted frame with its timestamp through the DevTools screencast.
async function record(win, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await win.context().newCDPSession(win);
  const frames = []; let n = 0; let t0 = null;
  cdp.on('Page.screencastFrame', async f => {
    const t = f.metadata.timestamp; if (t0 === null) t0 = t;
    const name = `f${String(n++).padStart(5, '0')}.png`;
    fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, 'base64'));
    frames.push({ t: +(t - t0).toFixed(4), name });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  const viewport = await win.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  return {
    marks: {}, rects: {},
    mark(k) { this.marks[k] = frames.length ? frames[frames.length - 1].t : 0; },
    // a named region of the window (CSS px) the composer may push in on
    rect(k, r) { if (r) this.rects[k] = { x: r.x, y: r.y, w: r.w, h: r.h }; },
    async stop() {
      await cdp.send('Page.stopScreencast');
      await win.waitForTimeout(200);
      fs.writeFileSync(path.join(dir, 'frames.json'), JSON.stringify({ frames, marks: this.marks, rects: this.rects, viewport }, null, 1));
      return frames;
    },
  };
}

async function waitForWake(win, timeout = 90000) {
  // The status bar shows the Wake version once the language server is connected.
  await win.waitForFunction(() => /Wake v\d/.test(document.querySelector('.statusbar')?.textContent || ''), null, { timeout });
}

// Full-window still via CDP (page.screenshot crops when window.zoomLevel is set).
async function shot(win, file) {
  const cdp = await win.context().newCDPSession(win);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  await cdp.detach();
}
module.exports = { shot, launch, installCursor, hideCursor, moveTo, find, command, openFile, gotoLine, record, waitForWake, WAKE, PROJECT, V };
