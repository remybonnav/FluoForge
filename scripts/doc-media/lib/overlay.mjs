// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* The annotation layer of the manual's pictures (scripts/doc-media), installed in the page with page.evaluate: numbered
   markers, highlight boxes, arrows with a note, a dimmed surround, a visible mouse pointer with click rings, and a key
   chip. Everything sits in one fixed layer above the app that never takes the pointer, and is removed before the
   next picture. Development tool only: not part of the app. */

/** Runs in the page: defines window.__doc. */
export function installOverlay() {
  if (window.__doc) return;
  const NS = 'http://www.w3.org/2000/svg', ACCENT = '#e3192d', HALO = '#ffffff', INK = '#1b1b1f';
  const layer = document.createElement('div');
  Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483647' });
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
  Object.assign(svg.style, { position: 'absolute', inset: '0', overflow: 'visible' });
  layer.appendChild(svg);
  const notes = document.createElement('div');
  Object.assign(notes.style, { position: 'absolute', inset: '0' });
  layer.appendChild(notes);
  const cursorLayer = document.createElementNS(NS, 'svg');
  cursorLayer.setAttribute('width', '100%'); cursorLayer.setAttribute('height', '100%');
  Object.assign(cursorLayer.style, { position: 'absolute', inset: '0', overflow: 'visible' });
  layer.appendChild(cursorLayer);
  document.documentElement.appendChild(layer);

  const el = (name, attrs, parent = svg) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent.appendChild(e); return e; };
  const rectOf = (target) => {
    if (Array.isArray(target)) return { x: target[0], y: target[1], w: target[2], h: target[3] };
    const nodes = typeof target === 'string' ? [...document.querySelectorAll(target)] : [target];
    const rs = nodes.filter(Boolean).map(n => n.getBoundingClientRect()).filter(r => r.width || r.height);
    if (!rs.length) throw new Error('overlay: nothing visible for ' + target);
    const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
    return { x, y, w: Math.max(...rs.map(r => r.right)) - x, h: Math.max(...rs.map(r => r.bottom)) - y };
  };
  let cursor = null, keyChip = null, captionEl = null;

  window.__doc = {
    rectOf: (t) => rectOf(t),
    clear() { svg.replaceChildren(); notes.replaceChildren(); keyChip = null; captionEl = null; },
    /** A rounded highlight around a target (selector, element or [x, y, w, h]), `pad` px outside it. */
    box(target, { pad = 4, color = ACCENT, dashed = false } = {}) {
      const r = rectOf(target), a = { x: r.x - pad, y: r.y - pad, width: r.w + 2 * pad, height: r.h + 2 * pad, rx: 6, fill: 'none' };
      el('rect', { ...a, stroke: HALO, 'stroke-width': 6, opacity: 0.9 });
      el('rect', { ...a, stroke: color, 'stroke-width': 3, ...(dashed ? { 'stroke-dasharray': '8 5' } : {}) });
      return r;
    },
    /** Darkens everything outside the targets. */
    spotlight(targets, { pad = 6, opacity = 0.45 } = {}) {
      const id = 'doc-mask-' + Math.random().toString(36).slice(2);
      const mask = el('mask', { id }, el('defs', {}));
      el('rect', { x: 0, y: 0, width: '100%', height: '100%', fill: 'white' }, mask);
      for (const t of [].concat(targets)) { const r = rectOf(t); el('rect', { x: r.x - pad, y: r.y - pad, width: r.w + 2 * pad, height: r.h + 2 * pad, rx: 8, fill: 'black' }, mask); }
      el('rect', { x: 0, y: 0, width: '100%', height: '100%', fill: '#000', opacity, mask: `url(#${id})` });
    },
    /** A numbered marker. `at`: a target, placed on `side` of it ('left', 'right', 'top', 'bottom', 'center', 'top-left'…), or [x, y]. */
    badge(n, at, { side = 'left', gap = 6, r = 13 } = {}) {
      let cx, cy;
      if (Array.isArray(at) && at.length === 2) [cx, cy] = at;
      else {
        const b = rectOf(at), mx = b.x + b.w / 2, my = b.y + b.h / 2;
        const pos = { left: [b.x - gap - r, my], right: [b.x + b.w + gap + r, my], top: [mx, b.y - gap - r], bottom: [mx, b.y + b.h + gap + r],
          center: [mx, my], 'top-left': [b.x - gap / 2, b.y - gap / 2], 'top-right': [b.x + b.w + gap / 2, b.y - gap / 2],
          'bottom-left': [b.x - gap / 2, b.y + b.h + gap / 2], 'bottom-right': [b.x + b.w + gap / 2, b.y + b.h + gap / 2] }[side];
        [cx, cy] = pos;
      }
      el('circle', { cx, cy, r: r + 2.5, fill: HALO });
      el('circle', { cx, cy, r, fill: ACCENT });
      const t = el('text', { x: cx, y: cy + 0.5, fill: '#fff', 'font-family': 'Liberation Sans, Arial, sans-serif', 'font-size': r * 1.15, 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      t.textContent = String(n);
      return [cx, cy];
    },
    /** An arrow from a note to a target. `from` [x, y] where the arrow starts; `to` a target or [x, y]. */
    arrow(from, to, { side = 'center', color = ACCENT } = {}) {
      let tx, ty;
      if (Array.isArray(to) && to.length === 2) [tx, ty] = to;
      else {
        const b = rectOf(to);
        // the point of the target's box nearest to `from`, pulled 4 px out
        tx = Math.max(b.x - 4, Math.min(from[0], b.x + b.w + 4)); ty = Math.max(b.y - 4, Math.min(from[1], b.y + b.h + 4));
        if (side === 'center') { if (from[0] > b.x && from[0] < b.x + b.w && from[1] > b.y && from[1] < b.y + b.h) { tx = b.x + b.w / 2; ty = b.y + b.h / 2; } }
      }
      const dx = tx - from[0], dy = ty - from[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, head = 14;
      const bx = tx - ux * head, by = ty - uy * head, px = -uy * head * 0.5, py = ux * head * 0.5;
      el('line', { x1: from[0], y1: from[1], x2: bx, y2: by, stroke: HALO, 'stroke-width': 7, 'stroke-linecap': 'round' });
      el('polygon', { points: `${tx + ux * 2},${ty + uy * 2} ${bx + px * 1.3},${by + py * 1.3} ${bx - px * 1.3},${by - py * 1.3}`, fill: HALO });
      el('line', { x1: from[0], y1: from[1], x2: bx, y2: by, stroke: color, 'stroke-width': 3.5, 'stroke-linecap': 'round' });
      el('polygon', { points: `${tx},${ty} ${bx + px},${by + py} ${bx - px},${by - py}`, fill: color });
    },
    /** A note: dark text on a white card with an accent edge. `anchor`: which corner of the card sits at [x, y]. */
    note(text, [x, y], { anchor = 'top-left', width = null, n = null } = {}) {
      const card = document.createElement('div');
      Object.assign(card.style, { position: 'absolute', background: '#fff', color: INK, font: '600 14px/1.35 "Liberation Sans", Arial, sans-serif',
        padding: '7px 11px', borderRadius: '8px', borderLeft: `5px solid ${ACCENT}`, boxShadow: '0 2px 10px rgba(0,0,0,.28)', whiteSpace: width ? 'normal' : 'nowrap' });
      if (width) card.style.width = width + 'px';
      if (n != null) { const b = document.createElement('b'); b.textContent = n + '  '; b.style.color = ACCENT; card.appendChild(b); }
      card.appendChild(document.createTextNode(text));
      notes.appendChild(card);
      const r = card.getBoundingClientRect();
      const left = anchor.includes('right') ? x - r.width : anchor.includes('center') ? x - r.width / 2 : x;
      const top = anchor.includes('bottom') ? y - r.height : anchor.startsWith('middle') ? y - r.height / 2 : y;
      card.style.left = left + 'px'; card.style.top = top + 'px';
      return { x: left, y: top, w: r.width, h: r.height };
    },
    /** A note with an arrow to a target: the arrow starts at the card's edge nearest the target. */
    callout(text, [x, y], to, opts = {}) {
      const c = this.note(text, [x, y], opts), b = Array.isArray(to) && to.length === 2 ? { x: to[0], y: to[1], w: 0, h: 0 } : rectOf(to);
      const tx = b.x + b.w / 2, ty = b.y + b.h / 2;
      const from = [Math.max(c.x, Math.min(tx, c.x + c.w)), Math.max(c.y, Math.min(ty, c.y + c.h))];
      this.arrow(from, to, opts);
      return c;
    },
    /** The mouse pointer, drawn (screenshots do not show the real one). `down`: pressed. */
    pointer(x, y, { down = false, hidden = false } = {}) {
      if (!cursor) {
        cursor = el('g', {}, cursorLayer);
        el('path', { d: 'M0 0 L0 19 L4.6 14.6 L7.6 21.6 L10.6 20.3 L7.7 13.4 L13.8 13.4 Z', fill: '#111', stroke: '#fff', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, cursor);
        cursor.ring = el('circle', { cx: 0, cy: 0, r: 11, fill: ACCENT, opacity: 0.35 }, cursor);
        cursor.insertBefore(cursor.ring, cursor.firstChild);
      }
      cursor.setAttribute('transform', `translate(${x} ${y})`);
      cursor.ring.setAttribute('opacity', down ? 0.45 : 0);
      cursor.style.display = hidden ? 'none' : '';
    },
    /** A ring that grows where the mouse clicked; `t` from 0 to 1. */
    clickRing(x, y, t) {
      const g = el('g', { 'data-ring': 1 }, cursorLayer);
      el('circle', { cx: x, cy: y, r: 8 + 22 * t, fill: 'none', stroke: ACCENT, 'stroke-width': 3 * (1 - t) + 0.5, opacity: 1 - t }, g);
      return g;
    },
    clearRings() { cursorLayer.querySelectorAll('[data-ring]').forEach(n => n.remove()); },
    /** A caption saying what the recording shows now (or null to hide it), top left of `within` or of the window. */
    caption(text, within = null, at = 'top-left') {
      if (captionEl) { captionEl.remove(); captionEl = null; }
      if (!text) return;
      captionEl = document.createElement('div');
      Object.assign(captionEl.style, { position: 'absolute', background: ACCENT, color: '#fff', font: '700 16px/1.2 "Liberation Sans", Arial, sans-serif',
        padding: '8px 14px', borderRadius: '8px', boxShadow: '0 2px 10px rgba(0,0,0,.35)', border: '2px solid #fff' });
      captionEl.textContent = text;
      notes.appendChild(captionEl);
      const box = within ? rectOf(within) : { x: 0, y: 0, w: innerWidth, h: innerHeight }, r = captionEl.getBoundingClientRect();
      captionEl.style.left = (at.endsWith('right') ? box.x + box.w - r.width - 12 : box.x + 12) + 'px';
      captionEl.style.top = (at.startsWith('bottom') ? box.y + box.h - r.height - 12 : box.y + 12) + 'px';
    },
    /** A chip naming the keys pressed (or null to hide it), bottom centre of `within` (a target) or of the window. */
    keys(text, within = null) {
      if (keyChip) { keyChip.remove(); keyChip = null; }
      if (!text) return;
      keyChip = document.createElement('div');
      Object.assign(keyChip.style, { position: 'absolute', background: 'rgba(20,20,24,.88)', color: '#fff', font: '700 18px/1 "Liberation Sans", Arial, sans-serif',
        padding: '9px 14px', borderRadius: '9px', letterSpacing: '.3px', boxShadow: '0 2px 8px rgba(0,0,0,.35)' });
      keyChip.textContent = text;
      notes.appendChild(keyChip);
      const box = within ? rectOf(within) : { x: 0, y: 0, w: innerWidth, h: innerHeight }, r = keyChip.getBoundingClientRect();
      keyChip.style.left = (box.x + box.w / 2 - r.width / 2) + 'px'; keyChip.style.top = (box.y + box.h - r.height - 18) + 'px';
    },
  };
}
