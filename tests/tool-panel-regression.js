/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Choosing a tool opens its panel (P7-T1, 1.0.4). Before, setTool (js/tools/tool-switch.js) only gave the tool's
   panel the emphasis: a panel folded to its title, on another tab, below the fold of Properties or behind an icon
   of the left side stayed out of sight. Now choosing a tool (its button, its key) shows its panel, unfolded and in
   view, without taking the keyboard focus, and without changing the folded state remembered for next time.
   Selecting an object with the Select tool still only gives its panel the emphasis. */
async function runToolPanelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id);
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const D = await import(new URL('js/ui/dock.js', document.baseURI).href);
  const savedLayout = localStorage.getItem('fluoforge-panel-layout'), savedCollapsed = localStorage.getItem('fluoforge-collapsed-panels');
  const TOOLS = { crop: 'panel-crop', inset: 'panel-inset', text: 'panel-text', scalebar: 'panel-scalebar', legend: 'panel-legend',
    annotate: 'panel-annotate', shape: 'panel-shape', path: 'panel-path', freehand: 'panel-path' };
  const folded = id => $(id).querySelector('.panel-body').hidden;
  const fold = id => MFC_UI.setPanelExpanded($(id), false);
  const storedFolded = () => JSON.parse(localStorage.getItem('fluoforge-collapsed-panels') || '[]');
  /** The panel's title bar is on screen, inside every scrolling box around it. */
  const inView = id => {
    const r = $(id).querySelector('.panel-head').getBoundingClientRect();
    if (!r.height) return false;
    for (let el = $(id).parentElement; el && el !== document.body; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (!/(auto|scroll|hidden)/.test(s.overflowY) || el.hidden) continue;
      const b = el.getBoundingClientRect();
      if (r.top < b.top - 1 || r.bottom > b.bottom + 1) return false;
    }
    return r.top >= 0 && r.bottom <= innerHeight;
  };
  const shownInProperties = id => $('tab-properties').getAttribute('aria-selected') === 'true' && !$('inspector-properties').hidden && $(id).closest('#side-panel');
  const sections = () => { const s = $('inspector-sections'); for (let el = s; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) return el; return s; };
  const image = () => canvas.getObjects().find(o => o.mfcType === 'mfcImage');
  const choose = async tool => {
    canvas.setActiveObject(image()); canvas.requestRenderAll(); await frame(); MFC.setTool('select'); await frame();
    const b = $('tool-' + tool);
    b.focus(); if (document.activeElement !== b) b.focus(); // a mouse click focuses the button (headless Firefox's first focus() only focuses its window)
    b.click(); await frame();
  };
  try {
    D.resetPanelLayout(); localStorage.removeItem('fluoforge-collapsed-panels');
    document.querySelectorAll('#side-panel .panel').forEach(p => MFC_UI.setPanelExpanded(p, true));
    await MFC_PROJECT.loadProject(new File([await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).blob()], 'reference.mfcproj.zip'));
    document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
    await frame(); await MFC_TIFF.whenIdle();

    // 1. Each tool, its panel folded and Properties scrolled away from it, or the Layers tab shown.
    for (const [tool, id] of Object.entries(TOOLS)) {
      fold(id);
      const scroller = sections(); scroller.scrollTop = 0;
      await choose(tool);
      if ($(id).classList.contains('hidden')) throw new Error(`${tool}: its panel is not shown by this tool here`);
      assert(`${tool}: choosing the tool unfolds its folded panel, in view`, !folded(id) && shownInProperties(id) && inView(id), `${folded(id)} ${inView(id)}`);
      assert(`${tool}: the button keeps the focus, and the panel stays folded for next time`, document.activeElement === $('tool-' + tool) && storedFolded().includes(id), `${document.activeElement?.id || document.activeElement?.tagName} ${storedFolded()}`);
      MFC.setTool('select'); MFC_UI.setPanelExpanded($(id), true);
    }
    $('tab-layers').click(); await frame();
    fold('panel-shape');
    await choose('shape');
    assert('From the Layers tab, choosing Shape shows Properties with the Shape panel unfolded', shownInProperties('panel-shape') && !folded('panel-shape') && inView('panel-shape'));
    MFC.setTool('select');

    // 2. Its key: the same, and the focus does not move into the panel (the next key still works).
    fold('panel-text'); document.activeElement?.blur(); canvas.discardActiveObject();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 't', code: 'KeyT', bubbles: true, cancelable: true })); await frame();
    assert('The T key chooses Text and unfolds its panel; the focus stays out of the panel', $('tool-text').getAttribute('aria-pressed') === 'true' && !folded('panel-text') && inView('panel-text') &&
      !$('panel-text').contains(document.activeElement), document.activeElement?.id);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true, cancelable: true })); await frame();
    assert('The next key (R) still works: Shape, its panel unfolded', $('tool-shape').getAttribute('aria-pressed') === 'true' && !folded('panel-shape'));
    MFC.setTool('select');

    // 3. On the left side, and as an icon there.
    D.movePanel('panel-inset', 'left'); fold('panel-inset');
    await choose('inset');
    assert('A panel kept on the left is unfolded when its tool is chosen', $('panel-inset').closest('#left-dock') && !folded('panel-inset') && inView('panel-inset'));
    MFC.setTool('select');
    $('left-dock-icons-toggle').click(); await frame();
    assert('The left side shows icons, no flyout', $('dock-flyout').hidden);
    await choose('inset');
    assert('Left side as icons: choosing the tool opens its panel beside its icon, unfolded', !$('dock-flyout').hidden && $('panel-inset').closest('#dock-flyout') && !folded('panel-inset') &&
      document.activeElement === $('tool-inset'));
    MFC.setTool('select'); await frame();
    D.resetPanelLayout();

    // 4. The Select tool: selecting an object does not unfold its folded panel.
    fold('panel-channels');
    canvas.discardActiveObject(); await frame();
    canvas.setActiveObject(image()); canvas.fire('selection:created', { selected: [image()] }); await frame();
    assert('With the Select tool, selecting an image keeps the Channels panel folded (emphasis only)', folded('panel-channels') && $('panel-channels').classList.contains('panel-focused'));
    MFC.setTool('select'); await frame();
    assert('Choosing the Select tool does not unfold it either', folded('panel-channels'));
  } finally {
    MFC.setTool('select');
    D.resetPanelLayout();
    if (savedLayout === null) localStorage.removeItem('fluoforge-panel-layout'); else localStorage.setItem('fluoforge-panel-layout', savedLayout);
    if (savedCollapsed === null) localStorage.removeItem('fluoforge-collapsed-panels'); else localStorage.setItem('fluoforge-collapsed-panels', savedCollapsed);
    document.querySelectorAll('#side-panel .panel').forEach(p => MFC_UI.setPanelExpanded(p, !storedFolded().includes(p.id), false));
  }
  return checks;
}
