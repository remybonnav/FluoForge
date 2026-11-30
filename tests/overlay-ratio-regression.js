/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T10a: what is drawn over the canvas lands on what it marks at every screen pixel ratio. Windows laptops
   scale the display (125 %, 150 %), and browser zoom changes the ratio too; Fabric then gives the canvas
   that many pixels per CSS pixel. The overlays reset the canvas transform to draw, so they must put the
   ratio back. At ratios 1, 1.25 and 1.5 (set as Fabric's devicePixelRatio, which sizes the canvas), the
   canvas pixels themselves are read back:
   - the amber outline of a linked image (PI-T10) frames that image, with the same margin on every side;
   - a page guide (P3-T5) and a snap guide (P1-T6) are drawn at their place on the page. */
async function runOverlayRatioRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas();
  const C = await import(new URL('js/image/comparison.js', document.baseURI).href);
  const G = await import(new URL('js/layout/guides.js', document.baseURI).href);
  const SN = await import(new URL('js/layout/snap.js', document.baseURI).href);

  await MFC_PROJECT.createProject({ name: 'overlays', width: 600, height: 400, unit: 'px', dpi: 300 });
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  const png = async name => { const c = document.createElement('canvas'); c.width = 200; c.height = 140; const g = c.getContext('2d'); g.fillStyle = '#606060'; g.fillRect(0, 0, 200, 140); return new File([await new Promise(r => c.toBlob(r, 'image/png'))], name, { type: 'image/png' }); };
  await MFC.importFiles([await png('a.png'), await png('b.png')]); await MFC_TIFF.whenIdle();
  const [a, b] = canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  a.set({ originX: 'left', originY: 'top', left: 40, top: 40, scaleX: 1, scaleY: 1 }); b.set({ originX: 'left', originY: 'top', left: 300, top: 200, scaleX: 0.8, scaleY: 0.8 });
  [a, b].forEach(o => o.setCoords());
  C.linkImages([a, b]);
  G.setGuides([{ axis: 'v', pos: 271 }]);

  // Canvas pixels of one colour: their bounding box, in canvas (device) pixels.
  const near = (d, i, [r, g, bl]) => Math.abs(d[i] - r) < 40 && Math.abs(d[i + 1] - g) < 40 && Math.abs(d[i + 2] - bl) < 40;
  const boxOf = (colour, region = null) => {
    const el = canvas.lowerCanvasEl, d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = 0; y < el.height; y++) for (let x = 0; x < el.width; x++) {
      if (region && (x < region[0] || x > region[2] || y < region[1] || y > region[3])) continue;
      if (near(d, (y * el.width + x) * 4, colour)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    return x1 < 0 ? null : [x0, y0, x1, y1];
  };
  const AMBER = [240, 160, 32], CYAN = [18, 164, 196], MAGENTA = [224, 54, 143];
  const original = fabric.devicePixelRatio;
  try {
    for (const ratio of [1, 1.25, 1.5]) {
      fabric.devicePixelRatio = ratio;
      canvas.setDimensions({ width: canvas.getWidth(), height: canvas.getHeight() });
      const el = canvas.lowerCanvasEl, vpt = canvas.viewportTransform;
      assert(`Ratio ${ratio}: the canvas has ${ratio} pixels per CSS pixel`, canvas.getRetinaScaling() === ratio && Math.abs(el.width - canvas.getWidth() * ratio) <= 1);
      const toDevice = (x, y) => [(x * vpt[0] + vpt[4]) * ratio, (y * vpt[3] + vpt[5]) * ratio];

      // The linked outline around image a, while b is selected.
      canvas.discardActiveObject(); canvas.setActiveObject(b); canvas.renderAll();
      const r = a.getBoundingRect(true, true), [ix0, iy0] = toDevice(r.left, r.top), [ix1, iy1] = toDevice(r.left + r.width, r.top + r.height);
      const o = boxOf(AMBER, [ix0 - 20 * ratio, iy0 - 20 * ratio, ix1 + 20 * ratio, iy1 + 20 * ratio]);
      const margins = o && [ix0 - o[0], iy0 - o[1], o[2] - ix1, o[3] - iy1];
      assert(`Ratio ${ratio}: the dashed outline of the linked image frames it, 2 to 5 CSS px out on every side`,
        o && margins.every(m => m >= 2 * ratio && m <= 5 * ratio), JSON.stringify({ image: [ix0, iy0, ix1, iy1].map(Math.round), outline: o }));

      // A page guide at x = 271.
      canvas.discardActiveObject(); canvas.renderAll();
      const [gx] = toDevice(271, 0), [, pageTop] = toDevice(0, 0), [, pageBottom] = toDevice(0, 400);
      const guide = boxOf(CYAN, [0, pageTop + 5 * ratio, el.width, pageTop + 30 * ratio]);
      assert(`Ratio ${ratio}: a page guide is drawn at its place`, guide && Math.abs((guide[0] + guide[2]) / 2 - gx) <= 1.5 * ratio, JSON.stringify({ want: Math.round(gx), got: guide }));

      // A snap guide: image a dragged to 3 px from the page's left edge snaps to it.
      a.set({ left: 3 }); a.setCoords(); SN.snapObjectPosition(a); canvas.renderAll();
      const snapped = SN.snapGuides(), [sx] = toDevice(snapped && snapped.x != null ? snapped.x : NaN, 0);
      const line = boxOf(MAGENTA, [0, pageBottom - 40 * ratio, el.width, pageBottom - 10 * ratio]);
      assert(`Ratio ${ratio}: a snap guide is drawn at the edge it snapped to`, snapped && snapped.x === 0 && a.left === 0 && line && Math.abs((line[0] + line[2]) / 2 - sx) <= 1.5 * ratio,
        JSON.stringify({ want: Math.round(sx), got: line, snapped }));
      SN.clearSnapGuides(); a.set({ left: 40 }); a.setCoords();
    }
  } finally {
    fabric.devicePixelRatio = original;
    canvas.setDimensions({ width: canvas.getWidth(), height: canvas.getHeight() });
    canvas.renderAll();
  }
  return { checks };
}
