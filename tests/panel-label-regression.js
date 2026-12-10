/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P6-T4: the Panel label tool (formerly Channel legend; js/tools/legend.js, js/tools/side-labels.js).
   - Its name: the tool's title and name, its panel, the docked panel's name, the command palette and the
     selection bar's hint say Panel label, and nothing in them says "legend"; the L key still chooses it;
     choosing it adds nothing (PI-T17, for every tool button).
   - One "Add labels" button at the top; two parts, Channel label and Condition label, each with a tick box:
     channel labels only, a condition label only, or both, each in one History step (Undo removes them all);
     nothing ticked adds nothing; a part not ticked has its settings greyed out (disabled).
   - Which panels get channel labels with two rows of panels placed by hand: every row, or only the outer one
     on the labels' side (the top row, the bottom row, the first or the last column), the words following the
     side; then a note, and a warning when a panel of another row shows other channels.
   - Labels made before: a project saved by 0.1.72 with a one-box Channel legend, side labels and an
     auto-label opens; the legend is an ordinary text box edited with the Text panel (kept after save and
     reopen) and the side label still follows its panel.
   - The new controls have titles, take the keyboard focus, and read in all four themes. */
async function runPanelLabelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), reg = MFC.getRegistry(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;
  const steps = () => MFC.getHistory().index;
  const labels = () => canvas.getObjects().filter(o => o.type === 'textbox' && o.mfcSideLabel);
  const names = () => labels().filter(l => l.mfcSideLabel.kind === 'name'), conditions = () => labels().filter(l => l.mfcSideLabel.kind === 'condition');
  const namedIds = () => names().map(l => l.mfcSideLabel.for).sort().join();
  const select = list => { canvas.discardActiveObject(); canvas.setActiveObject(list.length > 1 ? new fabric.ActiveSelection(list, { canvas }) : list[0]); canvas.fire('selection:created', { selected: list }); };
  const choose = (id, value) => { const el = $(id); el.value = String(value); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const toast = () => ({ text: $('toast').textContent, kind: $('toast-box').dataset.kind, shown: !$('toast-box').classList.contains('hidden') });
  const closeMessages = () => { document.querySelectorAll('#message-stack .message-kept').forEach(b => b.remove()); $('toast-box').classList.add('hidden'); $('toast').textContent = ''; };
  /** A small 2-channel 16-bit ImageJ hyperstack, made here. */
  const tiff = (name, W = 16, H = 12) => {
    const C = 2, header = `ImageJ=1.54p\nimages=${C}\nchannels=${C}\nhyperstack=true\nunit=micron\n`;
    const desc = new TextEncoder().encode(header + '\0'), tags = 10, ifdSize = 2 + tags * 12 + 4, planeBytes = W * H * 2;
    let size = 8 + desc.length;
    const layout = Array.from({ length: C }, () => { const ifd = size; size += ifdSize; const data = size; size += planeBytes; return { ifd, data }; });
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8.set([0x49, 0x49]); dv.setUint16(2, 42, true); dv.setUint32(4, layout[0].ifd, true); u8.set(desc, 8);
    layout.forEach(({ ifd, data }, c) => {
      let p = ifd; dv.setUint16(p, tags, true); p += 2;
      const tag = (id, type, count, value) => { dv.setUint16(p, id, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, count, true); if (type === 3 && count === 1) dv.setUint16(p + 8, value, true); else dv.setUint32(p + 8, value, true); p += 12; };
      tag(256, 4, 1, W); tag(257, 4, 1, H); tag(258, 3, 1, 16); tag(259, 3, 1, 1); tag(262, 3, 1, 1); tag(270, 2, desc.length, 8);
      tag(273, 4, 1, data); tag(277, 3, 1, 1); tag(278, 4, 1, H); tag(279, 4, 1, planeBytes);
      dv.setUint32(p, c + 1 < C ? layout[c + 1].ifd : 0, true);
      for (let i = 0; i < W * H; i++) dv.setUint16(data + i * 2, (i * 37 + c * 900) % 4000, true);
    });
    return new File([buf], name, { type: 'image/tiff' });
  };
  try {
    await MFC_PROJECT.createProject({ name: 'Panel label', width: 10, height: 10, unit: 'cm', dpi: 300 });
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC.importFiles(['a.tif', 'b.tif', 'c.tif', 'd.tif'].map(n => tiff(n))); await MFC_TIFF.whenIdle(); await document.fonts.ready;
    const imgs = canvas.getObjects().filter(o => o.mfcType === 'mfcImage');
    // Two rows placed by hand, not quite aligned: control (a, b) above, KO (c, d) below. d shows other channels.
    const spots = [[150, 200], [282, 206], [150, 360], [284, 356]];
    imgs.forEach((img, i) => { const k = 120 / img.width; img.set({ left: spots[i][0], top: spots[i][1], scaleX: k, scaleY: k }); img.setCoords(); });
    imgs.forEach((img, i) => { const ch = reg[img.mfcId].rawImage.channels; Object.assign(ch[0], { name: 'DAPI', color: 'blue', enabled: true }); Object.assign(ch[1], { name: i === 3 ? 'RFP' : 'GFP', color: i === 3 ? 'red' : 'green', enabled: true }); });
    MFC.pushHistory();
    const [a, b, c, d] = imgs, ids = o => o.mfcId;

    // ---- The name ----
    const tool = $('tool-legend'), panel = $('panel-legend');
    const A = await import(new URL('js/core/actions.js', document.baseURI).href);
    const DOCK = await import(new URL('js/ui/dock.js', document.baseURI).href);
    MFC.setTool('select'); canvas.discardActiveObject(); canvas.fire('selection:cleared');
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true })); await frame();
    assert('The L key still chooses the tool', MFC.currentTool === 'legend' && !panel.classList.contains('hidden'));
    const palette = A.actionById('tool.legend');
    assert('It is called Panel label: the tool button\'s name and title, its panel, the docked panel\'s name, the command palette and the selection bar',
      tool.getAttribute('aria-label') === 'Panel label' && /^Panel label tool \(L\): channel labels and condition labels/.test(tool.title) && panel.querySelector('h3').textContent === 'Panel label' &&
      DOCK.panelName('panel-legend') === 'Panel label' && /^Panel label tool/.test(A.labelOf(palette, {})) && $('sel-label').textContent === 'Panel label tool' && /Add labels in the Panel label panel/.test($('sel-tool-hint').textContent),
      [tool.title, DOCK.panelName('panel-legend'), A.labelOf(palette, {}), $('sel-label').textContent, $('sel-tool-hint').textContent].join(' | '));
    const words = [tool.title, tool.getAttribute('aria-label'), panel.textContent, ...[...panel.querySelectorAll('[title]')].map(e => e.title), ...[...panel.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')),
      DOCK.panelName('panel-legend'), A.labelOf(palette, {}), A.titleOf(palette, {}) || '', $('sel-label').textContent, $('sel-tool-hint').textContent].join(' ');
    assert('…and nothing in them says "legend" (channel label, condition label instead)', !/legend/i.test(words) && /channel label/i.test(words) && /condition label/i.test(words),
      (words.match(/.{0,40}legend.{0,40}/i) || [''])[0]);

    // ---- The panel: Add labels, two parts, ticks ----
    const add = $('labels-add'), tickName = $('label-channel'), tickCond = $('label-condition');
    assert('Add labels is the panel\'s one button, at the top (before the layouts and both parts); the old two buttons are gone',
      add.textContent === 'Add labels' && !$('legend-add') && !$('side-add') && [...panel.querySelectorAll('button')].filter(x => !x.classList.contains('side-layout-btn') && !x.closest('.panel-head, .color-palette') && !x.classList.contains('panel-toggle') && !x.classList.contains('panel-act')).length === 1 &&
      !!(add.compareDocumentPosition(panel.querySelector('.side-layouts')) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(add.compareDocumentPosition(panel.querySelector('.label-part')) & Node.DOCUMENT_POSITION_FOLLOWING),
      [...panel.querySelectorAll('button')].filter(x => !x.classList.contains('side-layout-btn') && !x.closest('.color-palette')).map(x => x.id || x.className).join());
    const parts = [...panel.querySelectorAll('.label-part')];
    assert('Two parts, each under a rule with its tick box as heading: Channel label, Condition label; both ticked at first',
      parts.length === 2 && parts.every(p => parseFloat(getComputedStyle(p).borderTopWidth) >= 1) && parts[0].contains(tickName) && parts[1].contains(tickCond) &&
      parts.map(p => p.querySelector('.label-part-head').textContent.trim()).join() === 'Channel label,Condition label' && tickName.checked && tickCond.checked);
    assert('With nothing selected, Add labels is off and the status says what to do', add.disabled && /Select the panels to label/.test($('labels-status').textContent));
    select([a, b, c, d]); await frame();
    assert('Four panels in two rows selected: Add labels is on and the status counts them and their rows', !add.disabled && $('labels-status').textContent === 'The labels go against the 4 selected panels (2 rows).', $('labels-status').textContent);

    // Both, then each alone: exactly that, one History step each (Undo removes all of it).
    let before = steps();
    add.click(); await frame();
    assert('Both ticked: a channel label on each of the 4 panels and one condition label for all, in one History step',
      names().length === 4 && conditions().length === 1 && conditions()[0].mfcSideLabel.for.length === 4 && steps() === before + 1, `${names().length} ${conditions().length} ${steps() - before}`);
    await MFC.undo(); await frame();
    assert('…Undo removes them all', labels().length === 0 && steps() === before);
    tickCond.click(); await frame();
    const condControls = ['side-label-text', 'side-label-side', 'side-label-fill', 'side-label-border', 'side-label-border-color', 'side-label-turn'];
    assert('Condition label unticked: its settings are greyed out (disabled), the channel label\'s are not',
      !tickCond.checked && condControls.every(id => $(id).disabled) && parts[1].classList.contains('off') && !parts[0].classList.contains('off') && !$('side-name-side').disabled && !$('side-name-band').disabled);
    select([a, b, c, d]); before = steps();
    add.click(); await frame();
    assert('Channel label only: 4 channel labels, no condition label, one History step', names().length === 4 && conditions().length === 0 && steps() === before + 1);
    await MFC.undo(); await frame();
    tickCond.click(); tickName.click(); await frame();
    assert('Channel label unticked: its settings are greyed out, the condition label\'s are back',
      ['side-name-side', 'side-name-band', 'side-name-turn', 'side-name-scope-every', 'side-name-scope-outer'].every(id => $(id).disabled) && parts[0].classList.contains('off') && condControls.filter(id => id !== 'side-label-turn').every(id => !$(id).disabled));
    select([a, b, c, d]); before = steps();
    add.click(); await frame();
    assert('Condition label only: one condition label for the 4 panels, no channel label, one History step', names().length === 0 && conditions().length === 1 && conditions()[0].mfcSideLabel.for.length === 4 && steps() === before + 1);
    await MFC.undo(); await frame();
    tickCond.click(); await frame();
    select([a, b, c, d]); await frame();
    const SL = await import(new URL('js/tools/side-labels.js', document.baseURI).href);
    before = steps(); closeMessages();
    SL.addSideLabels([a, b, c, d]);
    assert('Nothing ticked: Add labels is off, the status says to tick one, and nothing is added (a message says why)', add.disabled && /Tick Channel label, Condition label or both/.test($('labels-status').textContent) &&
      labels().length === 0 && steps() === before && /Tick Channel label, Condition label or both/.test(toast().text), $('labels-status').textContent + ' / ' + toast().text);
    tickName.click(); tickCond.click(); await frame();
    assert('Ticked again, both parts are back', tickName.checked && tickCond.checked && !parts.some(p => p.classList.contains('off')) && !add.disabled);

    // ---- Which panels get channel labels ----
    const every = $('side-name-scope-every'), outer = $('side-name-scope-outer'), note = $('side-name-scope-note');
    const scopeText = () => [$('side-name-scope-every-text').textContent, $('side-name-scope-outer-text').textContent].join(' / ');
    assert('Which panels: every row by default; the words follow the side ("Only the top row"), no note yet', every.checked && !outer.checked && scopeText() === 'Every row: each row gets its own / Only the top row' && note.hidden);
    tickCond.click(); await frame(); // channel labels only below
    select([a, b, c, d]); before = steps();
    add.click(); await frame();
    assert('Every row: each row gets its own channel labels (all 4 panels)', namedIds() === [a, b, c, d].map(ids).sort().join() && steps() === before + 1);
    outer.click(); await frame();
    assert('Only the top row chosen: a note says the labels name the top row\'s channels', outer.checked && !note.hidden && /the top row's images/.test(note.textContent), note.textContent);
    select([a, b, c, d]); before = steps(); closeMessages();
    add.click(); await frame();
    assert('Only the top row: channel labels on a and b only, the other row\'s are replaced (none left there), one History step', namedIds() === [a, b].map(ids).sort().join() && steps() === before + 1, namedIds());
    assert('…a warning says the labels name the top row\'s channels and that 1 panel in the other rows shows other channels', toast().kind === 'warning' && toast().shown &&
      /added to the top row only: they name the channels of its images\. 1 panel in the other rows shows other channels\./.test(toast().text), JSON.stringify(toast()));
    const pos = n => names().find(l => l.mfcSideLabel.for === ids(n));
    canvas.discardActiveObject(); // the panels stay selected after Add labels (P6-T6a): page coordinates
    assert('…each above its own panel', [a, b].every(p => pos(p) && pos(p).getBoundingRect(true, true).top + pos(p).getBoundingRect(true, true).height <= p.getBoundingRect(true, true).top + 1));
    reg[d.mfcId].rawImage.channels[1].name = 'GFP'; reg[d.mfcId].rawImage.channels[1].color = 'green';
    select([a, b, c, d]); closeMessages();
    add.click(); await frame();
    assert('When every row shows the same channels, no warning', namedIds() === [a, b].map(ids).sort().join() && !(toast().shown && toast().kind === 'warning') && !document.querySelector('#message-stack .message-kept'), JSON.stringify(toast()));
    reg[d.mfcId].rawImage.channels[1].name = 'RFP'; reg[d.mfcId].rawImage.channels[1].color = 'red';
    const sides = { bottom: [c, d], left: [a, c], right: [b, d] }, outerWords = { bottom: 'Only the bottom row', left: 'Only the first column', right: 'Only the last column' };
    const got = [];
    for (const [side, want] of Object.entries(sides)) {
      choose('side-name-side', side); await frame();
      select([a, b, c, d]); closeMessages();
      add.click(); await frame();
      got.push({ side, words: $('side-name-scope-outer-text').textContent, ok: namedIds() === want.map(ids).sort().join() && names().every(l => l.mfcSideLabel.side === side), named: namedIds() });
    }
    assert('Only the outer one on each side: the bottom row (c, d), the first column (a, c), the last column (b, d), the words following the side',
      got.every(g => g.ok && g.words === outerWords[g.side]) && $('side-name-scope-every-text').textContent === 'Every column: each column gets its own', JSON.stringify(got));
    every.click(); choose('side-name-side', 'top'); tickCond.click(); await frame();
    assert('Every row chosen again: the note goes', note.hidden && every.checked);
    while (labels().length) { await MFC.undo(); await frame(); } // back to no labels

    // ---- Controls: titles, keyboard, four themes ----
    MFC.setTool('select'); MFC.setTool('legend'); select([a, b]); await frame();
    const own = [add, tickName, tickCond, every, outer];
    assert('The new controls each have a title (their own or their label\'s)', own.every(el => (el.title || el.closest('[title]')?.title || '').length > 10));
    const focusable = async el => { el.focus(); if (document.activeElement !== el) { await frame(); el.focus(); await frame(); } return document.activeElement === el; };
    const focused = []; for (const el of own) focused.push(await focusable(el));
    assert('…and take the keyboard focus (in the Tab order)', focused.every(Boolean) && own.every(el => el.tabIndex >= 0), focused.join());
    outer.click(); await frame();
    const luminance = rgb => { const [r2, g, b2] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r2 + 0.7152 * g + 0.0722 * b2; };
    const ratio = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
    const opaque = el => { for (let e = el; e; e = e.parentElement) { const col = getComputedStyle(e).backgroundColor; if (!/rgba\(.*,\s*0\)$|transparent/.test(col)) return col; } return 'rgb(255,255,255)'; };
    const savedTheme = document.documentElement.dataset.theme, ratios = [];
    for (const theme of ['light', 'sage', 'dark', 'slate']) {
      document.documentElement.dataset.theme = theme;
      for (const el of [add, $('label-channel-title'), $('label-condition-title'), $('side-name-scope-title'), $('side-name-scope-every-text'), $('side-name-scope-outer-text'), note, $('labels-status')])
        ratios.push({ theme, id: el.id, r: ratio(getComputedStyle(el).color, opaque(el)) });
    }
    if (savedTheme) document.documentElement.dataset.theme = savedTheme; else delete document.documentElement.dataset.theme;
    assert('The new texts (headings, choices, the note in the warning colour, the status, Add labels) read in all four themes (contrast at least 4.5)', ratios.every(x => x.r >= 4.5),
      JSON.stringify(ratios.filter(x => x.r < 4.5)));
    every.click();

    // ---- No tool button adds an object by itself (PI-T17) ----
    const C = await import(new URL('js/tools/crop.js', document.baseURI).href);
    const acted = [];
    for (const toolButton of document.querySelectorAll('.tool-btn[data-tool]')) {
      MFC.setTool('select'); canvas.setActiveObject(a);
      const objects = canvas.getObjects().slice(), count = MFC.getHistory().labels.length;
      toolButton.click();
      const added = canvas.getObjects().filter(o => !objects.includes(o) && !MFC.isHelper(o) && o !== C.cropRect);
      if (added.length || MFC.getHistory().labels.length !== count) acted.push(toolButton.dataset.tool);
    }
    MFC.setTool('select');
    assert('No tool button adds an object or a History step by itself, with an image selected (Panel label included)', !acted.length && document.querySelectorAll('.tool-btn[data-tool]').length >= 9, acted.join());

    // ---- Labels made before P6-T4 ----
    const old = await (await fetch('tests/fixtures/long-names-v0.1.72.fluoforge', { cache: 'no-store' })).arrayBuffer();
    await MFC_PROJECT.loadProject(new File([old], 'long-names-v0.1.72.fluoforge'));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC_TIFF.whenIdle(); await frame();
    const texts = () => canvas.getObjects().filter(o => o.type === 'textbox');
    const legend = texts().find(t => !t.mfcSideLabel && !t.mfcAutoLabel), side = texts().find(t => t.mfcSideLabel && t.mfcSideLabel.kind === 'name');
    const image = canvas.getObjects().find(o => o.mfcType === 'mfcImage');
    assert('A project saved by 0.1.72 opens with its one-box Channel legend (an ordinary text box) and its side label', !!legend && legend.mfcType === 'text' && /DAPI/.test(legend.text) && !!side && !!image);
    MFC.setTool('select'); canvas.setActiveObject(legend); canvas.fire('selection:created', { selected: [legend] }); await frame();
    assert('…selecting the legend opens the Text panel, as before', !$('panel-text').classList.contains('hidden') && panel.classList.contains('hidden'));
    legend.set({ text: 'Edited channels', styles: {} }); MFC.pushHistory();
    const sideBefore = side.getBoundingRect(true, true);
    image.set({ left: image.left + 40 }); image.setCoords(); canvas.fire('object:modified', { target: image }); MFC.pushHistory(); await frame();
    const sideAfter = side.getBoundingRect(true, true);
    assert('…its side label still follows its panel (moved 40 px with it)', near(sideAfter.left - sideBefore.left, 40, 1), `${sideBefore.left} -> ${sideAfter.left}`);
    const next = MFC_PROJECT.prepareSave(true, 'old-labels'), archive = await MFC_PROJECT.buildArchive(next); await MFC_PROJECT.commitSave(next);
    await MFC_PROJECT.loadProject(new File([archive], 'old-labels.fluoforge'));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await MFC_TIFF.whenIdle(); await frame();
    assert('…the edited legend is kept after save and reopen, and the side label is still linked', texts().some(t => t.text === 'Edited channels' && !t.mfcSideLabel) && texts().some(t => t.mfcSideLabel && t.mfcSideLabel.kind === 'name'));
    return { checks };
  } finally {
    MFC.setTool('select');
    closeMessages();
  }
}
