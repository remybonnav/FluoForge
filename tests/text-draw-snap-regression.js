/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* PI-T6: text boxes drawn to size, and text that snaps when resized. With mouse events on the canvas:
   - the Text tool: a drag draws a text box of the dragged width and height (its box height), which
     keeps that size when typed into; a click still inserts a 200 px wide box; each is one History step;
   - B-T1: a new box starts with its placeholder "Text" selected, so typing replaces it; Esc right away keeps
     "Text", undo is as before, and a Size set after typing reaches the whole box;
   - B-T2: a Text panel edit reaches a highlighted range while it is highlighted (also through a chain of panel
     edits, the range drawn after editing ends), and the whole box after typing, Esc, another selection or undo;
     Bold, Italic and Underline clicked on their letter follow the button's state, shown for the highlight;
   - resizing a text box by its side handle snaps its edge to a guide (the width changes), by its bottom
     handle snaps its box height, by a corner snaps and scales the text, the opposite corner staying put;
   - not with the Text panel's "Snap when resizing" off (a preference), nor with Alt held. */
async function runTextDrawSnapRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), near = (a, b, tol = 0.75) => Math.abs(a - b) <= tol;
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const $ = id => document.getElementById(id);
  const G = await import(new URL('js/layout/guides.js', document.baseURI).href);
  const P = await import(new URL('js/core/preferences.js', document.baseURI).href);
  const el = canvas.upperCanvasEl;
  const scale = () => el.getBoundingClientRect().width / canvas.getWidth();
  const client = (x, y) => { const r = el.getBoundingClientRect(), v = canvas.viewportTransform, k = scale(); return { clientX: r.left + (x * v[0] + v[4]) * k, clientY: r.top + (y * v[3] + v[5]) * k }; };
  const fromScreen = (sx, sy) => { const r = el.getBoundingClientRect(), k = scale(); return { clientX: r.left + sx * k, clientY: r.top + sy * k }; };
  const mouse = (type, at, keys = {}, target = el) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, ...keys, ...at }));
  const dragPage = async (x1, y1, x2, y2) => { mouse('mousedown', client(x1, y1)); mouse('mousemove', client((x1 + x2) / 2, (y1 + y2) / 2), {}, document); mouse('mousemove', client(x2, y2), {}, document); mouse('mouseup', client(x2, y2), {}, document); await frame(); };
  /** Drags a text box's handle (`corner`) to page point (x, y); `during` reads the box before the mouse is released. */
  async function dragHandle(box, corner, x, y, keys = {}, during = null) {
    box.setCoords();
    const c = box.oCoords[corner];
    mouse('mousedown', fromScreen(c.x, c.y), keys);
    const to = client(x, y), from = fromScreen(c.x, c.y);
    mouse('mousemove', { clientX: (from.clientX + to.clientX) / 2, clientY: (from.clientY + to.clientY) / 2 }, keys, document);
    mouse('mousemove', to, keys, document);
    const seen = during ? during() : null;
    mouse('mouseup', to, keys, document);
    await frame();
    return seen;
  }
  const rect = o => o.getBoundingRect(true, true);
  const savedSnap = P.getPreference('text.snapResize');

  try {
    await MFC_PROJECT.createProject({ name: 'Text drawn', width: 1200, height: 800, unit: 'px', dpi: 300 });
    await frame();

    // ---- drawing a text box ----
    let steps = MFC.getHistory().labels.length;
    MFC.setTool('text');
    await dragPage(100, 100, 400, 250);
    let box = canvas.getActiveObject();
    assert('A drag with the Text tool draws a text box of that size: 300 × 150 px at (100, 100)', box && box.type === 'textbox' && near(box.left, 100) && near(box.top, 100) && near(box.width, 300) && near(box.mfcBoxHeight, 150) && near(box.height, 150),
      box && JSON.stringify({ left: box.left, top: box.top, width: box.width, height: box.height, boxHeight: box.mfcBoxHeight }));
    assert('…in one History step, editing its text, back to the Select tool', MFC.getHistory().labels.length === steps + 1 && box.isEditing && MFC.currentTool === 'select', MFC.getHistory().labels.length - steps);
    assert('…and no dashed preview is left on the canvas', !canvas.getObjects().some(o => o.mfcIsPreview));
    box.exitEditing();
    box.set('text', 'A longer caption typed into the drawn box'); box.initDimensions(); box.setCoords(); canvas.fire('object:modified', { target: box });
    assert('Typed into, it keeps its drawn size (the text wraps inside it)', near(box.width, 300) && near(box.height, 150) && box._textLines.length > 1, `${box.width} × ${box.height}, ${box._textLines.length} lines`);
    steps = MFC.getHistory().labels.length;
    MFC.setTool('text');
    mouse('mousedown', client(700, 500)); mouse('mouseup', client(700, 500), {}, document); await frame();
    const clicked = canvas.getActiveObject();
    assert('A click still inserts a text box as before: 200 px wide, at the point, no box height of its own', clicked !== box && clicked.type === 'textbox' && near(clicked.left, 700) && near(clicked.top, 500) && clicked.width === 200 && !clicked.mfcBoxHeight &&
      MFC.getHistory().labels.length === steps + 1, JSON.stringify({ left: clicked.left, width: clicked.width, h: clicked.mfcBoxHeight }));
    clicked.exitEditing(); canvas.remove(clicked);

    // ---- B-T1: a new box starts with its placeholder selected, so typing replaces it ----
    // Types as a browser does into Fabric's hidden textarea: each character replaces the textarea's selection.
    const type = (t, s) => {
      const ta = t.hiddenTextarea;
      for (const ch of s) {
        const a = ta.selectionStart, b = ta.selectionEnd;
        ta.value = ta.value.slice(0, a) + ch + ta.value.slice(b);
        ta.selectionStart = ta.selectionEnd = a + ch.length;
        ta.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
      }
    };
    const pressEsc = t => { const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { get: () => 27 }); t.hiddenTextarea.dispatchEvent(e); };
    const boxId = box.mfcId, byId = id => canvas.getObjects().find(o => o.mfcId === id);
    steps = MFC.getHistory().labels.length;
    MFC.setTool('text');
    await dragPage(100, 450, 400, 600);
    const dragged = canvas.getActiveObject();
    assert('B-T1: a drawn text box starts editing with its placeholder "Text" selected', dragged && dragged.type === 'textbox' && dragged !== box && dragged.isEditing && dragged.text === 'Text' &&
      dragged.selectionStart === 0 && dragged.selectionEnd === 4 && dragged.hiddenTextarea.selectionStart === 0 && dragged.hiddenTextarea.selectionEnd === 4,
      dragged && JSON.stringify({ text: dragged.text, start: dragged.selectionStart, end: dragged.selectionEnd }));
    type(dragged, 'Control'); pressEsc(dragged); await frame();
    assert('…so typing "Control" then Esc gives exactly "Control" (not "ControlText")', dragged.text === 'Control' && !dragged.isEditing, JSON.stringify(dragged.text));
    const draggedId = dragged.mfcId;
    assert('…in two History steps, as before: the box added, then its text edited', MFC.getHistory().labels.length === steps + 2, MFC.getHistory().labels.slice(steps).join(' | '));
    await MFC.undo(); await frame();
    assert('One undo brings back the placeholder, as before', byId(draggedId) && byId(draggedId).text === 'Text', byId(draggedId) && byId(draggedId).text);
    await MFC.undo(); await frame();
    assert('…and a second takes the box away', !byId(draggedId) && byId(boxId), canvas.getObjects().filter(o => o.type === 'textbox').map(o => o.text).join(' | '));
    box = byId(boxId);

    MFC.setTool('text');
    mouse('mousedown', client(700, 600)); mouse('mouseup', client(700, 600), {}, document); await frame();
    const typed = canvas.getActiveObject();
    assert('A clicked text box also starts with "Text" selected', typed && typed.type === 'textbox' && typed.isEditing && typed.selectionStart === 0 && typed.selectionEnd === 4,
      typed && JSON.stringify({ text: typed.text, start: typed.selectionStart, end: typed.selectionEnd }));
    type(typed, 'Control'); pressEsc(typed); await frame();
    assert('…and typing "Control" then Esc gives exactly "Control"', typed.text === 'Control' && !typed.isEditing, JSON.stringify(typed.text));
    canvas.setActiveObject(typed); await frame();
    const size0 = typed.fontSize;
    $('text-size').value = '10'; $('text-size').dispatchEvent(new Event('change', { bubbles: true })); await frame();
    const ownSizes = Object.values(typed.styles || {}).flatMap(line => Object.values(line)).filter(s => s.fontSize != null);
    assert('…then a new Size in the Text panel applies to the whole box: no character keeps a size of its own (the placeholder\'s selection is not kept as a range)',
      typed.fontSize !== size0 && ownSizes.length === 0, JSON.stringify({ size0, size: typed.fontSize, styles: typed.styles }));
    canvas.remove(typed);

    MFC.setTool('text');
    mouse('mousedown', client(900, 100)); mouse('mouseup', client(900, 100), {}, document); await frame();
    const untouched = canvas.getActiveObject();
    pressEsc(untouched); await frame();
    assert('Esc right after the click leaves the word "Text", as before', untouched.text === 'Text' && !untouched.isEditing, JSON.stringify(untouched.text));
    canvas.remove(untouched);

    // ---- B-T2: a Text panel edit reaches a highlighted range only while it is still highlighted ----
    const T = await import(new URL('js/tools/text.js', document.baseURI).href);
    /** A text box made with the Text tool, `text` typed into it, then Esc (still selected). */
    const typedBox = async text => {
      MFC.setTool('text');
      mouse('mousedown', client(600, 300)); mouse('mouseup', client(600, 300), {}, document); await frame();
      const t = canvas.getActiveObject(); type(t, text); pressEsc(t); await frame();
      return t;
    };
    /** Highlights characters a…b while editing, as Shift+arrows do (Fabric fires selection:changed). */
    const highlight = (t, a, b) => { canvas.setActiveObject(t); if (!t.isEditing) t.enterEditing(); t.selectionStart = a; t.selectionEnd = b; t._updateTextarea(); t._fireSelectionChanged(); };
    const own = (t, prop) => Object.values(t.styles || {}).flatMap(line => Object.entries(line).filter(([, s]) => s[prop] != null).map(([i]) => +i));
    const setSize = async v => { $('text-size').value = String(v); $('text-size').dispatchEvent(new Event('change', { bubbles: true })); await frame(); };
    const escape = async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await frame(); };
    const letter = id => $(id).firstElementChild; // the B, I or U inside the button: where a click usually lands

    let t2 = await typedBox('Text');
    t2.enterEditing(); t2.selectAll(); // Ctrl+A records the whole text as the range…
    type(t2, 'Control'); pressEsc(t2); await frame(); // …which typing replaces
    let sizeBefore = t2.fontSize; await setSize(10);
    assert('B-T2: Ctrl+A, typing, Esc, then Size: the whole box takes it, no character keeps an old range\'s size', t2.text === 'Control' && t2.fontSize !== sizeBefore && own(t2, 'fontSize').length === 0, JSON.stringify(t2.styles));
    canvas.remove(t2);

    t2 = await typedBox('Wild type');
    highlight(t2, 5, 9); type(t2, 'KO'); pressEsc(t2); await frame();
    sizeBefore = t2.fontSize; await setSize(10);
    assert('Typing over a highlighted word, Esc, then Size: the whole box', t2.text === 'Wild KO' && t2.fontSize !== sizeBefore && own(t2, 'fontSize').length === 0, JSON.stringify(t2.styles));
    canvas.remove(t2);

    t2 = await typedBox('Ca2+');
    highlight(t2, 2, 4); $('text-superscript').click(); await frame();
    const sup = () => t2.styles[0][2].fontSize / t2.fontSize, ratio0 = sup();
    assert('Superscript on a highlighted "2+" ends editing and keeps the range for the next panel edit', !t2.isEditing && JSON.stringify(T.panelRange(t2)) === JSON.stringify({ id: t2.mfcId, start: 2, end: 4 }), JSON.stringify(T.panelRange(t2)));
    await escape();
    assert('Esc forgets it', T.panelRange(t2) === null);
    sizeBefore = t2.fontSize; await setSize(40);
    assert('…so a new Size is the box\'s: the superscript keeps its ratio to it, the other characters have no size of their own',
      t2.fontSize !== sizeBefore && Math.abs(sup() - ratio0) < 1e-9 && JSON.stringify(own(t2, 'fontSize')) === '[2,3]' && t2.styles[0][2].deltaY < 0, JSON.stringify({ ratio0, ratio: sup(), styles: t2.styles }));
    canvas.remove(t2);

    t2 = await typedBox('Control cells');
    highlight(t2, 8, 13); pressEsc(t2); await frame();
    letter('text-bold').click(); await frame();
    assert('Highlight a word, Esc, then Bold: the whole box is bold', t2.fontWeight === 'bold' && own(t2, 'fontWeight').length === 0, JSON.stringify({ weight: t2.fontWeight, styles: t2.styles }));
    canvas.remove(t2);

    t2 = await typedBox('Control cells');
    highlight(t2, 8, 13); await frame();
    assert('While a word is highlighted, Bold shows that word\'s weight (off)', !$('text-bold').classList.contains('active'));
    letter('text-bold').click(); await frame();
    assert('Bold while editing a highlighted word: only that word, as before', t2.fontWeight === 'normal' && JSON.stringify(own(t2, 'fontWeight')) === '[8,9,10,11,12]' && t2.styles[0][8].fontWeight === 'bold', JSON.stringify(t2.styles));
    assert('…the word stays highlighted for the next panel edit, and the Bold button shows it bold', JSON.stringify(T.panelRange(t2)) === JSON.stringify({ id: t2.mfcId, start: 8, end: 13 }) && $('text-bold').classList.contains('active'));
    const shot = () => { const c = canvas.toCanvasElement(1); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
    const withRange = shot();
    letter('text-bold').click(); await frame();
    assert('…so Bold again makes the word normal again (its button showed it bold)', t2.styles[0][8].fontWeight === 'normal' && t2.fontWeight === 'normal', JSON.stringify(t2.styles));
    letter('text-bold').click(); await frame();
    T.forgetTextSelection(); await frame();
    const without = shot();
    assert('The kept highlight is drawn on screen only: a picture of the canvas is the same with and without it', withRange.length === without.length && withRange.every((v, i) => v === without[i]));
    canvas.remove(t2);

    t2 = await typedBox('Control cells');
    const boxSize = t2.fontSize;
    highlight(t2, 8, 13); await setSize(30);
    const wordSize = t2.styles[0][8].fontSize;
    assert('A chain of Size edits on a highlighted word: the first reaches the word and ends editing', !t2.isEditing && wordSize && JSON.stringify(own(t2, 'fontSize')) === '[8,9,10,11,12]', JSON.stringify(t2.styles));
    await setSize(40);
    assert('…and the next one too (the range kept between panel edits), the box keeping its size', t2.styles[0][8].fontSize !== wordSize && t2.styles[0][12].fontSize === t2.styles[0][8].fontSize && JSON.stringify(own(t2, 'fontSize')) === '[8,9,10,11,12]' && t2.fontSize === boxSize,
      JSON.stringify({ size: t2.fontSize, styles: t2.styles }));
    await MFC.undo(); await frame();
    t2 = canvas.getObjects().find(o => o.mfcId === t2.mfcId);
    assert('Undo forgets the kept range', T.panelRange(t2) === null);
    canvas.remove(t2);

    t2 = await typedBox('Treated');
    highlight(t2, 4, 7); pressEsc(t2); await frame(); await escape();
    canvas.discardActiveObject(); await frame(); canvas.setActiveObject(t2); await frame();
    sizeBefore = t2.fontSize; await setSize(10);
    assert('Highlight, Esc, deselect, select again, then Size: the whole box', t2.fontSize !== sizeBefore && own(t2, 'fontSize').length === 0, JSON.stringify(t2.styles));
    canvas.remove(t2);

    const pair = [await typedBox('One'), await typedBox('Two')];
    for (const [id, prop, on] of [['text-bold', 'fontWeight', 'bold'], ['text-italic', 'fontStyle', 'italic'], ['text-underline', 'underline', true]]) {
      for (const p of pair) { canvas.setActiveObject(p); await frame(); letter(id).click(); await frame(); }
      assert(`${id.slice(5)[0].toUpperCase() + id.slice(6)} clicked on its letter, box after box: each box takes it (the button's state, not the letter's)`, pair.every(p => p[prop] === on), pair.map(p => p[prop]).join(', '));
    }
    pair.forEach(p => canvas.remove(p));
    canvas.setActiveObject(box); await frame();

    // ---- resizing snaps ----
    G.setGuides([{ axis: 'v', pos: 520 }, { axis: 'h', pos: 330 }]);
    canvas.setActiveObject(box); await frame();
    assert('The Text panel has "Snap when resizing", on by default', $('text-snap-resize') && $('text-snap-resize').checked && P.getPreference('text.snapResize') === true);
    const threshold = P.getPreference('snap.distance') / MFC.getZoomLevel();
    const off = Math.min(4, threshold / 2); // within the snap distance at this zoom
    const left0 = box.left;
    await dragHandle(box, 'mr', 520 - off, 175);
    assert('Its right side handle dragged near a guide snaps the edge onto it: the width changes, the left edge stays', near(rect(box).left + rect(box).width, 520) && near(box.left, left0),
      `${rect(box).left + rect(box).width} (threshold ${threshold.toFixed(1)})`);
    await dragHandle(box, 'mb', 300, 330 - off);
    assert('Its bottom handle near a guide snaps the box height onto it', near(rect(box).top + rect(box).height, 330) && near(box.top, 100), rect(box).top + rect(box).height);
    const guidesBefore = JSON.stringify(MFC.getDocProps().guides);
    const altSeen = await dragHandle(box, 'mr', 520 + 3 * off, 175, { altKey: true }, () => ({ transform: !!canvas._currentTransform }));
    assert('A handle lying on the guide it snapped to can be grabbed again: the box resizes and the guide stays', altSeen.transform && JSON.stringify(MFC.getDocProps().guides) === guidesBefore, JSON.stringify(MFC.getDocProps().guides));
    const altRight = rect(box).left + rect(box).width;
    assert('With Alt held (Fabric then resizes from the centre), it does not snap: the edge stops where the mouse is', altSeen.transform && near(altRight, 520 + 3 * off, 1.5) && !near(altRight, 520, 0.3), altRight + ' ' + JSON.stringify(altSeen));
    await dragHandle(box, 'mr', 520 - off, 175); // back on the guide

    // ---- the option off ----
    $('text-snap-resize').click(); await frame();
    assert('Unticking "Snap when resizing" turns the preference off', P.getPreference('text.snapResize') === false);
    await dragHandle(box, 'mr', 520 - off, 175);
    assert('With the option off, the side handle stops where the mouse is, not on the guide', near(rect(box).left + rect(box).width, 520 - off, 1.5) && !near(rect(box).left + rect(box).width, 520, 0.3),
      rect(box).left + rect(box).width);
    await dragHandle(box, 'mb', 300, 330 - off);
    assert('…and so does the bottom handle', near(rect(box).top + rect(box).height, 330 - off, 1.5) && !near(rect(box).top + rect(box).height, 330, 0.3), rect(box).top + rect(box).height);
    $('text-snap-resize').click(); await frame();
    assert('Ticking it again turns it back on', P.getPreference('text.snapResize') === true);

    // ---- a corner scales the text, and snaps ----
    await dragHandle(box, 'mr', 480, 175); await dragHandle(box, 'mr', 520 - off, 175); // back on the guides
    await dragHandle(box, 'mb', 300, 290); await dragHandle(box, 'mb', 300, 330 - off);
    assert('Ticked again, it snaps again', near(rect(box).left + rect(box).width, 520) && near(rect(box).top + rect(box).height, 330), JSON.stringify(rect(box)));
    const before = rect(box);
    const seen = await dragHandle(box, 'br', 520 + 30, 330 + 40 - off, {}, () => { const r = rect(box); return { right: r.left + r.width, bottom: r.top + r.height, left: r.left, top: r.top, scale: box.scaleX, t: canvas._currentTransform && canvas._currentTransform.corner + '/' + canvas._currentTransform.action }; });
    assert('A corner scales the text, the opposite corner staying put', near(seen.left, before.left) && near(seen.top, before.top) && seen.scale > 1, JSON.stringify(seen));
    await MFC.undo(); await frame(); // back to the box before that corner drag
    box = canvas.getObjects().find(o => o.type === 'textbox'); canvas.setActiveObject(box); await frame();
    const r0 = rect(box), f = 1.25, gx = Math.round(r0.left + r0.width * f);
    G.setGuides([{ axis: 'v', pos: gx }]); await frame();
    // The mouse on the box's diagonal, a little short of the guide: the corner snaps onto it.
    const k = (gx - off - r0.left) / r0.width;
    const seen2 = await dragHandle(box, 'br', r0.left + r0.width * k, r0.top + r0.height * k, {}, () => { const r = rect(box); return { right: r.left + r.width, left: r.left, top: r.top, sx: box.scaleX, sy: box.scaleY }; });
    assert('…and its moving corner snaps onto a guide: the text scales so its edge lands on it, uniformly', near(seen2.right, gx) && near(seen2.left, r0.left) && near(seen2.top, r0.top) && near(seen2.sx, seen2.sy, 1e-6), JSON.stringify({ gx, ...seen2 }));
    assert('…and letting go folds the scale into the font size', box.scaleX === 1 && box.fontSize > 24, `${box.scaleX} ${box.fontSize}`);
  } finally {
    P.setGlobalPreference('text.snapResize', savedSnap);
    MFC.setTool('select');
  }
  return checks;
}
