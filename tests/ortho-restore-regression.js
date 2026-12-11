/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T7a: orthogonal views and 3D views take their new size after Undo, Redo, reopening and pasting. On a synthetic
   2-channel, 8-slice 16-bit stack (as ortho-gap-regression), a panel brought back by Undo, Redo, reopening or a paste
   whose views change size (their gap, their depth from the Z step) shows its whole new picture: its width and height
   are the new picture's, nothing cropped, its top-left corner where it was, as on a panel just added. The same for a
   3D view whose frame Height changes after Undo (its centre stays). Before, such a panel kept its old size. */
async function runOrthoRestoreRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const idle = async () => { await MFC_TIFF.whenIdle(); await frame(); await MFC_TIFF.whenIdle(); await frame(); };
  const errors = [], report = MFC_ERRORS.report;
  MFC_ERRORS.report = (e, o) => { errors.push((o && o.title ? o.title + ': ' : '') + e.message); report(e, o); };

  // ---- the stack ----
  const W = 40, H = 30, C = 2, Z = 8, T = 1, D = 16, GAP = 10;
  const code = (x, y, z, t) => x + 64 * y + 2048 * z + 16384 * t;
  const voxel = (c, x, y, z, t) => (c === 0 ? code(x, y, z, t) : 65535 - code(x, y, z, t));
  const tiff = (() => {
    const pages = [];
    for (let t = 0; t < T; t++) for (let z = 0; z < Z; z++) for (let c = 0; c < C; c++) {
      const p = new Uint16Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) p[y * W + x] = voxel(c, x, y, z, t);
      pages.push(p);
    }
    const header = `ImageJ=1.54p\nimages=${C * Z * T}\nchannels=${C}\nslices=${Z}\nframes=${T}\nhyperstack=true\nmode=composite\nspacing=1\nunit=micron\nmin=0\nmax=65535\n`;
    const desc = new TextEncoder().encode(header + '\0'), tags = 11, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
    let size = 8 + desc.length; const rational = size; size += 8;
    const layout = pages.map(() => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
    dv.setUint32(rational, 2, true); dv.setUint32(rational + 4, 1, true); // 2 px per µm
    pages.forEach((page, i) => {
      const { ifd, data } = layout[i]; let p = ifd; dv.setUint16(p, tags, true); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
      tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes); tag(282, 5, 1, rational);
      dv.setUint32(p, i + 1 < pages.length ? layout[i + 1].ifd : 0, true);
      new Uint8Array(buf, data, planeBytes).set(new Uint8Array(page.buffer));
    });
    return new File([buf], 'xyz.tif', { type: 'image/tiff' });
  })();

  const views = () => canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
  const rawOf = p => MFC.getRegistry()[p.mfcId].rawImage;
  const orthos = () => views().filter(o => rawOf(o).ortho), ortho = () => orthos()[0], view3d = () => views().find(o => rawOf(o).view3d);
  const select = img => { canvas.discardActiveObject(); canvas.setActiveObject(img); MFC.refreshChannelPanel(); };
  const typed = async (id, value) => { $(id).value = String(value); $(id).dispatchEvent(new Event('change')); await idle(); };
  /** Waits until the panel's picture is redrawn at the views' new size (or gives up: the check then says what it is). */
  const settled = async p => { for (let i = 0; i < 50 && p.getElement().width !== Math.round(rawOf(p).width * MFC.getRegistry()[p.mfcId].workingScale); i++) await idle(); };
  /** The panel shows its whole picture: its size is the picture's, nothing cropped, its raw size is the views'. */
  const whole = p => { const el = p.getElement(); return p.width === el.width && p.height === el.height && !p.cropX && !p.cropY && p.mfcRawWidth === rawOf(p).width && p.mfcRawHeight === rawOf(p).height; };
  const shape = p => JSON.stringify({ panel: [p.width, p.height, p.cropX, p.cropY], picture: [p.getElement().width, p.getElement().height], raw: [rawOf(p).width, rawOf(p).height], saved: [p.mfcRawWidth, p.mfcRawHeight] });
  const corner = p => p.getPointByOrigin('left', 'top'), same = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
  /** Changes the gap of `p` and checks it takes the new size, its top-left corner kept. */
  const gapTo = async (p, gap, when) => {
    select(p); await idle();
    const at = corner(p), width = rawOf(p).width;
    await typed('ch-ortho-gap', gap); await settled(p);
    assert(`${when}: a gap of ${gap} px gives the panel its new size, the whole picture, its top-left corner where it was`,
      rawOf(p).orthoInfo.layout.gap === gap && rawOf(p).width !== width && whole(p) && same(corner(p), at) && !errors.length, shape(p) + errors.join(' | '));
  };

  try {
    await MFC_PROJECT.createProject({ name: 'ortho restore', width: 900, height: 600, unit: 'px', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles([tiff]); await idle();
    const stackPanel = views()[0];
    stackPanel.set({ originX: 'left', originY: 'top', left: 20, top: 20, scaleX: 4, scaleY: 4 }); stackPanel.setCoords();
    select(stackPanel); MFC.pushHistory();
    $('ch-add-ortho').click();
    for (let i = 0; i < 100 && !ortho(); i++) await frame();
    await idle();
    ortho().set({ left: 300, top: 40 }); ortho().setCoords(); MFC.pushHistory(); await idle();
    assert('Setting up: orthogonal views with a gap of 10 px, showing their whole picture', rawOf(ortho()).orthoInfo.layout.gap === GAP && whole(ortho()), shape(ortho()));

    // ---- a panel just added (as before) ----
    await gapTo(ortho(), 4, 'On the panel just added');

    // ---- after Undo ----
    await MFC.undo(); await idle();
    assert('Undo: the gap of 10 px again, the panel its size then', rawOf(ortho()).orthoInfo.layout.gap === GAP && whole(ortho()), shape(ortho()));
    await gapTo(ortho(), 20, 'After Undo');

    // ---- after Redo ----
    await MFC.undo(); await idle();
    await MFC.redo(); await idle();
    assert('Redo: the gap of 20 px again, the panel its size then', rawOf(ortho()).orthoInfo.layout.gap === 20 && whole(ortho()), shape(ortho()));
    await gapTo(ortho(), 0, 'After Redo');

    // ---- after reopening ----
    const next = MFC_PROJECT.prepareSave(true, 'ortho-restore'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], 'ortho-restore.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    assert('Reopened: no gap, the panel its size then', rawOf(ortho()).orthoInfo.layout.gap === 0 && whole(ortho()), shape(ortho()));
    // The depth, first: a Z step typed on the reopened panel makes XZ and YZ deeper.
    select(ortho()); await idle();
    const at = corner(ortho()), deep = rawOf(ortho()).orthoInfo.layout.D;
    await typed('ch-zstep', 3); await settled(ortho());
    assert('After reopening: a Z step of 3 µm makes the side views deeper and the panel takes their new size, its top-left corner where it was',
      ortho().mfcZStepUm === 3 && rawOf(ortho()).orthoInfo.layout.D > deep && whole(ortho()) && same(corner(ortho()), at), shape(ortho()) + ' D ' + deep + ' → ' + rawOf(ortho()).orthoInfo.layout.D);
    // Then reopened again, the gap.
    const again = MFC_PROJECT.prepareSave(true, 'ortho-restore'), archive2 = await MFC_PROJECT.buildArchive(again); await MFC_PROJECT.commitSave(again);
    await MFC_PROJECT.loadProject(new File([archive2], 'ortho-restore.fluoforge')); await idle();
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await gapTo(ortho(), 6, 'After reopening');

    // ---- a pasted copy ----
    select(ortho()); MFC.copySelection();
    const before = orthos().length;
    await MFC.pasteSelection(); await idle();
    const copy = orthos().find(o => o !== orthos()[0]);
    assert('Paste: a second panel of orthogonal views, showing its whole picture', orthos().length === before + 1 && copy && whole(copy), copy && shape(copy));
    await gapTo(copy, 12, 'On a pasted copy');

    // ---- a 3D view after Undo ----
    select(stackPanel); await idle();
    $('ch-add-view3d').click();
    for (let i = 0; i < 100 && !view3d(); i++) await frame();
    await idle();
    select(view3d()); await typed('ch-view3d-height', 2 * H); await settled(view3d());
    await MFC.undo(); await idle();
    assert('3D view, Undo: its frame the stack\'s height again, the panel its size then', rawOf(view3d()).height === H && whole(view3d()), shape(view3d()));
    select(view3d()); await idle();
    const centre = view3d().getCenterPoint();
    await typed('ch-view3d-height', 3 * H); await settled(view3d());
    assert('3D view, after Undo: a taller frame gives the panel its new size, the whole picture, centred where it was',
      rawOf(view3d()).height === 3 * H && whole(view3d()) && same(view3d().getCenterPoint(), centre) && Math.abs(view3d().getScaledHeight() / view3d().getScaledWidth() - 3 * H / W) < 0.01, shape(view3d()));
    assert('No error was reported', !errors.length, errors.join(' | '));
  } finally {
    MFC_ERRORS.report = report;
  }
  return checks;
}
