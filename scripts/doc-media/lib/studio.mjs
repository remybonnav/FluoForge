// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* Drives the real app in a headless Chromium for the manual's pictures (scripts/doc-media): a local static server for the
   repository, a page of the app, still pictures (PNG or JPEG) and recordings (animated GIF) with a drawn pointer.
   Development tool only: not part of the app. */
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright';
import { installOverlay } from './overlay.mjs';
import { decodePNG } from './png.mjs';
import { encodeGIF } from './gif.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.tif': 'image/tiff', '.wasm': 'application/wasm' };

export function startServer(root) {
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(root, path));
      if (!file.startsWith(root + sep) || file.includes(sep + '.git' + sep)) { res.writeHead(403).end(); return; }
      if (!(await stat(file)).isFile()) throw new Error('not a file');
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(await readFile(file));
    } catch { res.writeHead(404).end('Not found'); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export class Studio {
  constructor({ root, out, width = 1280, height = 800, log = console.log }) { Object.assign(this, { root, out, width, height, log }); this.made = []; }

  async start() {
    this.server = await startServer(this.root);
    this.url = `http://127.0.0.1:${this.server.address().port}/index.html?test=doc-media`;
    this.browser = await chromium.launch();
  }

  async stop() { await this.browser?.close(); this.server?.close(); }

  /** A fresh page of the app (its own browser profile, so no recent projects, drafts or preferences). */
  async open({ colorScheme = 'light', reducedMotion = 'reduce' } = {}) {
    if (this.context) await this.context.close();
    this.context = await this.browser.newContext({ viewport: { width: this.width, height: this.height }, deviceScaleFactor: 1, colorScheme, reducedMotion });
    const page = this.page = await this.context.newPage();
    page.setDefaultTimeout(30000);
    page.on('pageerror', e => this.log('  page error: ' + e.message));
    await page.goto(this.url);
    await page.waitForFunction(() => typeof MFC_PROJECT !== 'undefined');
    await page.evaluate(installOverlay);
    await page.mouse.move(this.width - 2, this.height - 2); // no hover state left on a control
    return page;
  }

  /** Waits until the app has nothing left to draw (decoding, rendering). */
  async idle(ms = 250) {
    await this.page.evaluate(async () => { if (window.MFC_TIFF && MFC_TIFF.whenIdle) await MFC_TIFF.whenIdle(); });
    await this.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await sleep(ms);
  }

  doc(method, ...args) { return this.page.evaluate(([m, a]) => window.__doc[m](...a), [method, args]); }
  /** A target's box on screen: [x, y, w, h], a CSS selector, or a Playwright selector (`:has-text(…)`, `text=…`). */
  async rect(target) {
    if (typeof target === 'string' && /:has-text|^text=|>>/.test(target)) {
      const b = await this.page.locator(target).first().boundingBox();
      if (!b) throw new Error('nothing visible for ' + target);
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    }
    return this.page.evaluate(t => window.__doc.rectOf(t), target);
  }

  /** A still picture. `clip` [x, y, w, h] or a target (selector) with `pad`; JPEG for pictures holding micrographs. */
  async still(name, { clip = null, pad = 0, quality = 88 } = {}) {
    let c = null;
    if (clip) {
      const r = Array.isArray(clip) ? { x: clip[0], y: clip[1], w: clip[2], h: clip[3] } : await this.rect(clip);
      const x = Math.max(0, Math.floor(r.x - pad)), y = Math.max(0, Math.floor(r.y - pad));
      c = { x, y, width: Math.min(this.width - x, Math.ceil(r.w + 2 * pad)), height: Math.min(this.height - y, Math.ceil(r.h + 2 * pad)) };
    }
    const jpeg = name.endsWith('.jpg');
    const path = join(this.out, name);
    await this.page.screenshot({ path, type: jpeg ? 'jpeg' : 'png', ...(jpeg ? { quality } : {}), ...(c ? { clip: c } : {}) });
    this.made.push(path);
    this.log('  ' + name);
    return path;
  }

  /** The figure itself, exported by the app (PNG at `dpi`) and saved as JPEG or PNG under `name`. */
  async figure(name, { dpi = 150, page = 0, quality = 90 } = {}) {
    const [file] = await this.page.evaluate(async ([dpi, page]) => {
      const out = await FluoForge.export({ format: 'png', dpi, pages: [page], encoding: 'base64' });
      return out.map(f => f.base64);
    }, [dpi, page]);
    const path = join(this.out, name);
    if (name.endsWith('.png')) await writeFile(path, Buffer.from(file, 'base64'));
    else {
      const view = await this.context.newPage();
      await view.setContent(`<body style="margin:0"><img id="f" src="data:image/png;base64,${file}"></body>`);
      const img = view.locator('#f');
      await img.evaluate(el => el.decode());
      await img.screenshot({ path, type: 'jpeg', quality });
      await view.close();
    }
    this.made.push(path);
    this.log('  ' + name);
    return path;
  }

  /** A recording of the region `clip` ([x, y, w, h] or a target with `pad`). */
  async record(name, clip, { pad = 0 } = {}) {
    const r = Array.isArray(clip) ? { x: clip[0], y: clip[1], w: clip[2], h: clip[3] } : await this.rect(clip);
    const x = Math.max(0, Math.floor(r.x - pad)), y = Math.max(0, Math.floor(r.y - pad));
    const box = { x, y, width: Math.min(this.width - x, Math.ceil(r.w + 2 * pad)), height: Math.min(this.height - y, Math.ceil(r.h + 2 * pad)) };
    return new Recording(this, name, box);
  }
}

/** Frames of a recording: every action moves the drawn pointer and adds frames. */
class Recording {
  constructor(studio, name, box) {
    Object.assign(this, { studio, name, box, page: studio.page, frames: [] });
    this.pos = [box.x + box.width * 0.6, box.y + box.height * 0.6];
  }

  async frame(delay = 80) {
    const png = await this.page.screenshot({ clip: this.box, type: 'png' });
    const img = decodePNG(png);
    this.frames.push({ data: img.data, delay });
  }

  async pointer(opts = {}) { await this.studio.doc('pointer', this.pos[0], this.pos[1], opts); }

  /** Holds the picture as it is for `ms`. */
  async hold(ms) { await this.pointer(); await this.frame(ms); }

  /** Moves the pointer (and the mouse) to [x, y] or to a target's centre, in `steps` frames. */
  async move(to, { steps = 12, ms = 40, down = false, dx = 0, dy = 0 } = {}) {
    let [tx, ty] = Array.isArray(to) ? to : await this.center(to);
    tx += dx; ty += dy;
    const [sx, sy] = this.pos;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.pos = [sx + (tx - sx) * e, sy + (ty - sy) * e];
      await this.page.mouse.move(this.pos[0], this.pos[1]);
      await this.pointer({ down });
      await this.frame(ms);
    }
  }

  /** A target's centre on screen, scrolled into view first if it is out of view (as a person would scroll to it). */
  async center(target) {
    if (typeof target === 'string') {
      if (/:has-text|^text=|>>/.test(target)) await this.page.locator(target).first().scrollIntoViewIfNeeded();
      else await this.page.evaluate(sel => { const el = document.querySelector(sel); if (el) el.scrollIntoView({ block: 'nearest' }); }, target);
    }
    const r = await this.studio.rect(target);
    return [r.x + r.w / 2, r.y + r.h / 2];
  }

  /** A click with a growing ring. `after` ms of frames once it is done. */
  async click(target = null, { move = {}, after = 300, button = 'left' } = {}) {
    if (target) await this.move(target, move);
    const [x, y] = this.pos;
    await this.pointer({ down: true }); await this.frame(90);
    await this.page.mouse.down({ button }); await this.page.mouse.up({ button });
    await this.ring(x, y);
    await this.settle(after);
  }

  async ring(x, y) {
    for (const t of [0.25, 0.55, 0.85]) { await this.studio.doc('clickRing', x, y, t); await this.pointer(); await this.frame(50); await this.studio.doc('clearRings'); }
  }

  /** Lets the app finish (renders, transitions) while recording. */
  async settle(ms = 300) {
    await this.studio.idle(60);
    const n = Math.max(1, Math.round(ms / 100));
    for (let i = 0; i < n; i++) { await this.pointer(); await this.frame(100); }
  }

  /** Drags from where the pointer is (or `from`) to `to`, with frames along the way. */
  async drag(from, to, { steps = 20, ms = 40, button = 'left', after = 300, modifiers = [] } = {}) {
    if (from) await this.move(from);
    for (const m of modifiers) await this.page.keyboard.down(m);
    await this.pointer({ down: true }); await this.frame(90);
    await this.page.mouse.down({ button });
    await this.move(to, { steps, ms, down: true });
    await this.page.mouse.up({ button });
    for (const m of modifiers) await this.page.keyboard.up(m);
    await this.settle(after);
  }

  /** Types text, a few characters a frame. */
  async type(text, { per = 2, ms = 70 } = {}) {
    for (let i = 0; i < text.length; i += per) { await this.page.keyboard.type(text.slice(i, i + per)); await this.pointer(); await this.frame(ms); }
  }

  /** Presses keys, showing them in a chip (label) while they act. */
  async key(keys, { label = keys, after = 400, within = null } = {}) {
    await this.studio.doc('keys', label, within);
    await this.pointer(); await this.frame(350);
    await this.page.keyboard.press(keys);
    await this.settle(after);
    await this.studio.doc('keys', null);
  }

  /** Shows a caption over the recording (null hides it), for `ms`. */
  async caption(text, ms = 0, at = this.captionAt || 'top-left') {
    await this.studio.doc('caption', text, text ? [this.box.x, this.box.y, this.box.width, this.box.height] : null, at);
    if (ms) await this.hold(ms);
  }

  async save() {
    await this.studio.doc('caption', null);
    await this.studio.doc('pointer', 0, 0, { hidden: true });
    const { buffer, frames } = encodeGIF(this.frames, this.box.width, this.box.height);
    const path = join(this.studio.out, this.name);
    await writeFile(path, buffer);
    this.studio.made.push(path);
    this.studio.log(`  ${this.name}: ${frames} frames, ${(buffer.length / 1024).toFixed(0)} KB`);
    this.frames = [];
    return path;
  }
}
