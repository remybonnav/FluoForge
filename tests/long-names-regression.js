/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P5-T3: long channel names are shortened in legends. A channel's name is written "Ch" + its number + "-" + its
   name, at most 10 characters ("Ch1-c1Mem." for "c1Membrane_c2Vessel_liver"):
   - a project saved by FluoForge 0.1.72 (tests/fixtures/long-names-v0.1.72.fluoforge: a Channel legend, side labels
     and a channel auto-label of a 25-character name) opens with every text unchanged, and its side label and
     auto-label still write whole names when they are filled again (a channel turned off, undone);
   - on the same image, a new Channel legend, new side labels (which replace the old ones, as before) and a new
     channel auto-label write the 10-character form; they keep it when filled again, and after save and reopen;
   - the Channels panel and Image info still show the whole name; quick figure headers keep their rule (Ch1). */
async function runLongNamesRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const L = await import(new URL('js/tools/legend.js', document.baseURI).href);
  const SL = await import(new URL('js/tools/side-labels.js', document.baseURI).href);
  const A = await import(new URL('js/tools/annotate.js', document.baseURI).href);
  const M = await import(new URL('js/image/montage.js', document.baseURI).href);
  const LONG = 'c1Membrane_c2Vessel_liver', SHORT = 'Ch1-c1Mem.';
  const open = async (file, name) => {
    await MFC_PROJECT.loadProject(new File([file], name));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC_TIFF.whenIdle();
  };
  const image = () => canvas.getObjects().find(o => o.mfcType === 'mfcImage' && !o.mfcMontageGroup);
  const raw = () => MFC.getRegistry()[image().mfcId].rawImage;
  const boxes = () => canvas.getObjects().filter(o => o.type === 'textbox');
  const kind = t => (t.mfcSideLabel ? (t.mfcSideLabel.kind === 'name' ? 'side' : 'condition') : t.mfcAutoLabel ? 'auto' : 'legend');
  const texts = list => list.filter(t => kind(t) !== 'condition').map(t => kind(t) + ':' + t.text).sort().join(' | ');
  const step = () => MFC.pushHistory(); // every History step fills side labels and auto-labels again

  // ---- a project saved by 0.1.72 ----
  const old = await (await fetch('tests/fixtures/long-names-v0.1.72.fluoforge', { cache: 'no-store' })).arrayBuffer();
  await open(old, 'long-names-v0.1.72.fluoforge');
  const whole = `auto:${LONG} DAPI | legend:${LONG} DAPI | side:${LONG} DAPI`;
  assert('A project saved by 0.1.72 opens with its legend, side label and channel auto-label unchanged (whole names)', texts(boxes()) === whole, texts(boxes()));
  raw().channels[1].enabled = false; MFC.recomposite(image()); await MFC_TIFF.whenIdle(); step();
  assert('…its side label and auto-label, filled again (a channel turned off), still write the whole name; the legend, plain text, is unchanged',
    texts(boxes()) === `auto:${LONG} | legend:${LONG} DAPI | side:${LONG}`, texts(boxes()));
  raw().channels[1].enabled = true; MFC.recomposite(image()); await MFC_TIFF.whenIdle(); step();
  assert('…and turned on again, the whole names come back', texts(boxes()) === whole, texts(boxes()));

  // ---- new labels on the same image ----
  const before = new Set(boxes());
  canvas.discardActiveObject(); canvas.setActiveObject(image());
  L.addChannelLegend([image()]);
  SL.addSideLabels([image()], { ...SL.sideLabelOptions });
  A.addAutoLabel('channels', [image()]);
  await MFC_TIFF.whenIdle();
  const made = () => boxes().filter(t => !before.has(t));
  assert('New side labels replace the panel\'s old ones, as before P5-T3; the old legend and auto-label stay',
    boxes().filter(t => kind(t) === 'side').length === 1 && texts([...before].filter(t => canvas.getObjects().includes(t))) === `auto:${LONG} DAPI | legend:${LONG} DAPI`);
  assert('A new Channel legend, new side labels and a new channel auto-label write "Ch1-" and the name in 10 characters, ending in "."',
    texts(made()) === `auto:${SHORT} Ch2-DAPI | legend:${SHORT} Ch2-DAPI | side:${SHORT} Ch2-DAPI`, texts(made()));
  const legend = made().find(t => kind(t) === 'legend'), first = legend.styles && legend.styles[0];
  assert('…each name keeps its channel\'s colour, letter by letter', first && first[0].fill === L.legendColor(raw().channels[0], 'black') &&
    first[SHORT.length + 1].fill === L.legendColor(raw().channels[1], 'black') && !first[SHORT.length], JSON.stringify(first).slice(0, 200));
  raw().channels[1].enabled = false; MFC.recomposite(image()); await MFC_TIFF.whenIdle(); step();
  assert('New side labels and auto-labels, filled again, keep the short form', texts(made()) === `auto:${SHORT} | legend:${SHORT} Ch2-DAPI | side:${SHORT}`, texts(made()));
  raw().channels[1].enabled = true; MFC.recomposite(image()); await MFC_TIFF.whenIdle(); step();

  // ---- save and reopen ----
  const next = MFC_PROJECT.prepareSave(true, 'long-names'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
  await open(archive, 'long-names.fluoforge'); step();
  assert('Saved and reopened: the old labels keep whole names and the new ones the short form, also once filled again',
    texts(boxes()) === `auto:${SHORT} Ch2-DAPI | auto:${LONG} DAPI | legend:${SHORT} Ch2-DAPI | legend:${LONG} DAPI | side:${SHORT} Ch2-DAPI`, texts(boxes()));

  // ---- whole names elsewhere ----
  canvas.discardActiveObject(); canvas.setActiveObject(image()); MFC.refreshChannelPanel();
  const shownName = document.querySelector('#channel-list .channel-row .ch-name');
  assert('The Channels panel still shows the whole name', shownName && shownName.textContent === LONG, shownName && shownName.textContent);
  assert('Quick figure headers keep their rule: a name over 10 characters is "Ch1"', M.shortChannelName(raw().channels[0], 0) === 'Ch1' && M.shortChannelName(raw().channels[1], 1) === 'DAPI');
  return { checks };
}
