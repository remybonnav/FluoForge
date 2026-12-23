/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P7-T9: workspaces, panel layouts saved under a name (js/ui/workspaces.js).
   - View ▸ Workspace: Default and the saved ones, a tick on the one in use, "changed" once a panel is moved;
   - Save workspace as… (a name, Default refused, asks before replacing); switching brings back places, order,
     icons, widths and folded panels, exactly, also in a newly loaded page; the theme does not change;
   - Default and Reset panel layout: every panel back, unfolded; Default is not in Manage workspaces…;
   - Manage workspaces…: Rename, Delete (asks), Export… and Import… (a file opened with nothing stored gives the
     same layout; bad files refused, nothing changed; a newer file keeps what this version does not know);
   - the command palette; the keyboard; titles; names stay text; the four themes; storage full. */
async function runWorkspacesRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id), frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const until = async (test, what) => { for (let i = 0; i < 400; i++) { if (await test()) { await frame(); return; } await new Promise(r => setTimeout(r, 10)); } throw new Error('Timed out waiting: ' + what); };
  const W = await import(new URL('js/ui/workspaces.js', document.baseURI).href);
  const D = await import(new URL('js/ui/dock.js', document.baseURI).href);
  const A = await import(new URL('js/core/actions.js', document.baseURI).href);
  const KEYS = ['fluoforge-workspaces', 'fluoforge-panel-layout', 'fluoforge-collapsed-panels', 'fluoforge-theme'];
  const kept = KEYS.map(k => localStorage.getItem(k)), themeBefore = document.documentElement.dataset.theme;
  const toasts = [], toast = MFC_UI.toast, download = MFC_EXPORT.download, picker = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker'), input = $('workspace-input');
  let downloaded = null, asked = null, written = null;
  const key = (target, k) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const dialog = () => document.querySelector('.workspace-modal'), question = () => document.querySelector('.workspace-modal .template-ask'), error = () => dialog().querySelector('.template-footer > .export-error').textContent;
  const openMenu = async () => { $('menu-view').focus(); $('menu-view').focus(); $('menu-view').click(); await frame(); };
  const entries = () => [...document.querySelectorAll('#view-workspaces [data-workspace]')];
  const menu = async () => { await openMenu(); const all = entries().map(b => `${b.getAttribute('aria-checked') === 'true' ? '*' : ''}${b.dataset.workspace}${b.querySelector('.menu-suffix') ? ' ' + b.querySelector('.menu-suffix').textContent : ''}`).join('|'); $('menu-view').click(); await frame(); return all; };
  const pick = async name => { await openMenu(); entries().find(b => b.dataset.workspace === name).click(); await frame(); };
  const save = async name => { await openMenu(); $('view-workspace-save').click(); await frame(); $('workspace-name').value = name; $('workspace-save-ok').click(); await frame(); };
  const manage = async () => { await openMenu(); $('view-workspace-manage').click(); await frame(); };
  const row = name => [...dialog().querySelectorAll('.workspace-item')].find(li => li.dataset.workspace === name);
  const rows = () => [...dialog().querySelectorAll('.workspace-item')].map(li => li.dataset.workspace).join('|');
  const choose = file => { const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; input.dispatchEvent(new Event('change')); };
  const folded = (doc = document) => D.PANEL_IDS.filter(id => doc.getElementById(id).querySelector('.panel-body').hidden);
  /** Everything a workspace holds, as the page shows it. */
  const seen = (doc = document) => JSON.stringify({ left: [...doc.querySelectorAll('#left-dock-list > .panel')].map(p => p.id), right: [...doc.querySelectorAll('#inspector-pinned > .panel')].map(p => p.id),
    icons: doc.getElementById('left-dock').classList.contains('dock-icons-mode'), widths: ['left-dock-splitter', 'side-panel-splitter'].map(id => doc.getElementById(id).getAttribute('aria-valuenow')), folded: folded(doc) });
  try {
    KEYS.slice(0, 3).forEach(k => localStorage.removeItem(k));
    MFC_UI.toast = m => { toasts.push(String(m)); };
    MFC_EXPORT.download = async (blob, name) => { downloaded = { name, text: await blob.text() }; };
    window.showSaveFilePicker = undefined;
    input.click = () => {};
    MFC_UI.applyTheme('light');
    D.resetPanelLayout(); await frame();
    const defaultSeen = seen();
    assert('At first there is Default only, in use', await menu() === '*Default');

    // ================= Save =================
    D.movePanel('panel-channels', 'left'); D.movePanel('panel-text', 'left', 0); D.movePanel('panel-check', 'right');
    MFC_UI.setPanelExpanded($('panel-text'), false);
    key($('left-dock-splitter'), 'ArrowRight'); key($('side-panel-splitter'), 'ArrowLeft'); await frame();
    const labels = seen();
    assert('Once a panel is moved, Default says (changed)', await menu() === '*Default (changed)');
    await openMenu(); $('view-workspace-save').click(); await frame();
    assert('Save workspace as… asks for a name (empty, focused), says what it holds and warns about the site data', dialog() && document.activeElement === $('workspace-name') && $('workspace-name').value === '' &&
      /does not hold the theme/.test(dialog().textContent) && /deleted if you clear its site data \(cache, cookies and site data\)/.test(dialog().querySelector('.template-warning').textContent));
    assert('Every control has a title', [...dialog().querySelectorAll('input, button')].every(c => c.title.length > 5));
    $('workspace-save-ok').click();
    assert('An empty name is refused', /Give the workspace a name/.test(error()) && dialog());
    $('workspace-name').value = ' default '; $('workspace-save-ok').click();
    assert('Default cannot be replaced', /Default is the built-in workspace/.test(error()) && dialog() && W.listWorkspaces().length === 1);
    $('workspace-name').value = '<img src=x id=hostile-ws>'; $('workspace-save-ok').click();
    assert('Saving closes the dialog, and the focus goes back to the View menu', !dialog() && document.activeElement === $('menu-view'));
    await frame();
    assert('It is saved, in use, and its name is text, never markup', !dialog() && await menu() === 'Default|*<img src=x id=hostile-ws>' && !$('hostile-ws') && /Saved the workspace/.test(toasts.at(-1)));
    W.renameWorkspace('<img src=x id=hostile-ws>', 'Labels');

    // ================= Switch =================
    await pick('Default');
    assert('Default gives the first layout, exactly, with every panel unfolded', seen() === defaultSeen && await menu() === '*Default|Labels');
    D.movePanel('panel-layers', 'left'); D.movePanel('panel-history', 'left'); await frame(); $('view-dock-icons').click(); await frame();
    const review = seen();
    await save('Review');
    MFC_UI.applyTheme('dark');
    await pick('Labels');
    assert('Choosing a workspace brings back places, order, icons, widths and folded panels, exactly', seen() === labels, seen() + ' / ' + labels);
    assert('The theme does not change', document.documentElement.dataset.theme === 'dark');
    MFC_UI.applyTheme('light');
    assert('It is ticked, unchanged', await menu() === 'Default|*Labels|Review');
    D.movePanel('panel-crop', 'left'); await frame();
    assert('Moving a panel says (changed) and leaves the saved workspace alone', await menu() === 'Default|*Labels (changed)|Review');
    await pick('Review'); assert('…switching does not ask, and is exact', !dialog() && seen() === review);
    await pick('Labels'); assert('…and coming back gives the workspace as saved', seen() === labels);
    MFC_UI.setPanelExpanded($('panel-crop'), false);
    assert('Folding a panel is a change too', await menu() === 'Default|*Labels (changed)|Review');
    MFC_UI.setPanelExpanded($('panel-crop'), true);
    assert('…and undoing it by hand is none', await menu() === 'Default|*Labels|Review');

    // ================= Replace =================
    MFC_UI.setPanelExpanded($('panel-check'), false);
    await openMenu(); $('view-workspace-save').click(); await frame();
    assert('Save workspace as… offers the name in use', $('workspace-name').value === 'Labels');
    $('workspace-name').value = 'LABELS'; $('workspace-save-ok').click();
    assert('A name already used (whatever its case): it asks, Cancel focused', /already a workspace "Labels"\. Replace it\?/.test(question().textContent) && document.activeElement.textContent === 'Cancel');
    key(document.activeElement, 'Escape');
    assert('Esc takes the question away, not the dialog; nothing is replaced', !question() && dialog() && await W.listWorkspaces()[1].changed);
    $('workspace-name').value = 'Labels'; $('workspace-save-ok').click(); question().querySelector('.template-ask-yes').click(); await until(() => !dialog(), 'replacing');
    const labels2 = seen();
    assert('Replace saves the layout in use under it, in its place', await menu() === 'Default|*Labels|Review' && labels2 !== labels);

    // ================= A newly loaded page =================
    const other = document.createElement('iframe'); other.src = '?test=workspaces-' + Date.now(); other.width = 1200; other.height = 700;
    document.body.append(other); await new Promise(r => { other.onload = r; });
    await until(() => other.contentDocument.getElementById('app-version')?.textContent && other.contentDocument.querySelector('#view-workspaces [data-workspace]'), 'the second page');
    const od = other.contentDocument;
    assert('A newly loaded page opens with the same layout and lists the workspaces', seen(od) === labels2 && [...od.querySelectorAll('#view-workspaces [data-workspace]')].map(b => b.dataset.workspace).join('|') === 'Default|Labels|Review');
    od.querySelector('#view-workspaces [data-workspace="Review"]').click(); await frame();
    assert('…and a workspace chosen there comes back exactly', seen(od) === review);
    other.remove();
    await pick('Review');

    // ================= The command palette =================
    const workspaceActions = () => A.allActions().filter(a => /^view\.workspace\./.test(a.id)).map(a => a.long).join('|');
    assert('The palette lists each workspace', workspaceActions() === 'Workspace: Default|Workspace: Labels|Workspace: Review', workspaceActions());
    A.runAction(A.actionById('view.workspace.labels'), {}); await frame();
    assert('…and running one switches to it', seen() === labels2);

    // ================= Manage: rename, export, delete =================
    await manage();
    assert('Manage workspaces… lists the saved ones, not Default, with Export…, Rename and Delete, titled and named', rows() === 'Labels|Review' && ['Labels', 'Review'].every(n => [...row(n).querySelectorAll('.template-actions button')].map(b => b.textContent).join() === 'Export…,Rename,Delete' &&
      [...row(n).querySelectorAll('button')].every(b => b.title.includes(n) && b.getAttribute('aria-label').includes(n))) && /in use/.test(row('Labels').textContent) && !/in use/.test(row('Review').textContent));
    row('Labels').querySelector('.workspace-rename').click();
    let field = question().querySelector('input'); field.value = 'review'; key(field, 'Enter'); await until(() => question().querySelector('.export-error').textContent, 'the error');
    assert('Rename refuses a name already used, in place', /already a workspace "Review"/.test(question().querySelector('.export-error').textContent) && rows() === 'Labels|Review');
    field.value = 'Default'; key(field, 'Enter'); await until(() => /built-in/.test(question().querySelector('.export-error').textContent), 'the error');
    field.value = 'Labelling'; key(field, 'Enter'); await until(() => rows() === 'Labelling|Review', 'the new name');
    assert('Enter renames it; it stays in use, and the keyboard on its row', W.listWorkspaces()[1].name === 'Labelling' && W.listWorkspaces()[1].current && document.activeElement === row('Labelling').querySelector('.workspace-rename') && !A.actionById('view.workspace.labels'));
    row('Labelling').querySelector('.workspace-export').click(); await until(() => downloaded, 'the file');
    const file = JSON.parse(downloaded.text);
    assert('Export… writes <name>.ffworkspace.json with its format, version, layout and folded panels, no theme', downloaded.name === 'Labelling.ffworkspace.json' && file.format === 'fluoforge-workspace' && file.version === 1 &&
      file.name === 'Labelling' && file.layout.left.join() === 'panel-text,panel-channels' && file.collapsed.includes('panel-check') && !/theme/i.test(downloaded.text), downloaded.text);
    window.showSaveFilePicker = async options => { asked = options; return { name: 'x.ffworkspace.json', createWritable: async () => ({ write: async b => { written = await b.text(); }, close: async () => {}, abort: async () => {} }) }; };
    row('Labelling').querySelector('.workspace-export').click(); await until(() => written, 'the chosen file');
    assert('Where there is a system Save dialog it suggests that name, with an ending Chrome accepts (16 characters at most)', asked.suggestedName === 'Labelling.ffworkspace.json' && written === downloaded.text &&
      Object.values(asked.types[0].accept).flat().every(e => e.length <= 16 && asked.suggestedName.endsWith(e)) && /x\.ffworkspace\.json, in the folder you chose/.test(toasts.at(-1)));
    row('Labelling').querySelector('.workspace-delete').click();
    assert('Delete asks first, Cancel focused', /Delete the workspace "Labelling"/.test(question().textContent) && document.activeElement.textContent === 'Cancel' && W.listWorkspaces().length === 3);
    question().querySelector('.template-ask-yes').click(); await until(() => rows() === 'Review', 'the deletion');
    assert('Delete removes it; the panels stay where they are; Default is in use, changed', seen() === labels2 && W.listWorkspaces()[0].current && W.listWorkspaces()[0].changed && document.activeElement === row('Review').querySelector('.workspace-delete'));
    key(dialog(), 'Escape');
    assert('Esc closes the dialog', !dialog());

    // ================= Import, in a browser with nothing stored =================
    KEYS.slice(0, 3).forEach(k => localStorage.removeItem(k)); D.resetPanelLayout(); await frame();
    await manage();
    assert('With none saved, it says how to add one; Import… is there', /None saved yet/.test(dialog().textContent) && document.activeElement === $('workspace-import') && /\.ffworkspace\.json/.test(input.accept));
    $('workspace-import').click(); choose(new File([downloaded.text], 'Labelling.ffworkspace.json')); await until(() => rows() === 'Labelling', 'the import');
    assert('Import… adds it without moving a panel', seen() === defaultSeen && W.listWorkspaces()[0].current);
    const before = localStorage.getItem(KEYS[0]);
    for (const [name, text, why] of [['notes.txt', 'hello', /not a workspace file/], ['t.json', '{"format":"fluoforge-template"}', /not a FluoForge workspace/], ['n.json', 'null', /not a FluoForge workspace/],
      ['bad.json', JSON.stringify({ ...file, layout: { left: 'panel-text' } }), /damaged/], ['none.json', JSON.stringify({ ...file, layout: undefined }), /damaged/]]) {
      $('workspace-import').click(); choose(new File([text], name)); await until(() => why.test(error()) && error().startsWith(name), 'refusing ' + name);
    }
    assert('Files that are not workspaces, or damaged, are refused with the reason; nothing changes', localStorage.getItem(KEYS[0]) === before && seen() === defaultSeen);
    $('workspace-import').click(); choose(new File([downloaded.text], 'again.json')); await until(question, 'the question');
    assert('A name already there: it asks before replacing', /already a workspace "Labelling"\. Replace it with the one from the file/.test(question().textContent) && !error());
    question().querySelector('.template-ask-yes').click(); await until(() => !question(), 'replacing'); 
    assert('Replaced: still one', rows() === 'Labelling');
    const newer = { ...file, version: 2, name: 'Newer', glow: 7, layout: { ...file.layout, left: ['panel-future', 'panel-text', 'panel-text'], leftWidth: 99999, floating: ['x'] }, collapsed: ['panel-future', 'panel-text'] };
    $('workspace-import').click(); choose(new File([JSON.stringify(newer)], 'newer.json')); await until(() => /Newer/.test(rows()), 'the newer file');
    assert('A file from a newer version is taken, and the message says so', /made by a newer FluoForge/.test(toasts.at(-1)));
    $('workspace-import').click(); choose(new File([JSON.stringify({ ...file, name: 'Default' })], 'd.json')); await until(() => /Default \(imported\)/.test(rows()), 'the workspace named Default');
    checks.push('A file whose workspace is called Default comes in under another name');
    key(dialog(), 'Escape');
    await pick('Labelling');
    assert('The imported workspace gives the same layout', seen() === labels2);
    await pick('Newer');
    assert('What this version knows of a newer one is used, within limits', D.panelLayout().left.join() === 'panel-text' && D.panelLayout().leftWidth === 520 && folded().join() === 'panel-text' && await menu() === 'Default|Labelling|*Newer|Default (imported)');
    const out = JSON.parse(W.workspaceText('newer'));
    assert('…and what it does not know is kept, and exported again', out.version === 2 && out.glow === 7 && out.layout.floating[0] === 'x' && out.layout.left[0] === 'panel-future' && out.collapsed[0] === 'panel-future');

    // ================= Reset panel layout; themes; keyboard; storage =================
    $('menu-view').click(); $('view-reset-panels').click(); await frame();
    assert('Reset panel layout still puts every panel back, unfolds them, and is the Default workspace', seen() === defaultSeen && W.listWorkspaces()[0].current && !W.listWorkspaces()[0].changed);
    await manage(); row('Newer').querySelector('.workspace-delete').click();
    const luminance = rgb => { const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contrast = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); }, ratios = [];
    for (const t of ['light', 'sage', 'dark', 'slate']) {
      document.documentElement.dataset.theme = t;
      const panel = getComputedStyle(dialog()).backgroundColor, w = getComputedStyle(dialog().querySelector('.template-warning'));
      ratios.push(contrast(w.color, w.backgroundColor), ...['.workspace-name', '.hint', '.template-ask p'].map(s => contrast(getComputedStyle(dialog().querySelector(s)).color, panel)));
    }
    document.documentElement.dataset.theme = 'light';
    assert('Its texts are readable in all four themes (contrast ≥ 4.5)', ratios.every(r => r >= 4.5), ratios.map(r => r.toFixed(1)).join());
    key(document.activeElement, 'Escape');
    $('workspace-manage-close').focus(); $('workspace-manage-close').focus(); key($('workspace-manage-close'), 'Tab');
    assert('Tab from the last button goes to the first', document.activeElement === row('Labelling').querySelector('.workspace-export'));
    key(dialog(), 'Escape');
    await openMenu(); entries()[0].focus(); entries()[0].focus(); key(entries()[0], 'ArrowDown');
    assert('↓ moves through the workspaces of the menu', document.activeElement === entries()[1]);
    key(document.activeElement, 'Escape');
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    try { await save('Too many'); assert('When the browser cannot store it, the dialog says so and stays', /could not store the workspace/.test(error()) && dialog()); } finally { Storage.prototype.setItem = setItem; }
    key(dialog(), 'Escape');
    localStorage.setItem(KEYS[0], '{"items":[null,{"name":5},"x"]'); assert('A damaged list starts again', await menu() === '*Default');
  } finally {
    document.querySelectorAll('.workspace-backdrop').forEach(b => b.remove());
    delete input.click; MFC_UI.toast = toast; MFC_EXPORT.download = download;
    if (picker) Object.defineProperty(window, 'showSaveFilePicker', picker); else delete window.showSaveFilePicker;
    localStorage.removeItem(KEYS[0]); D.resetPanelLayout();
    KEYS.forEach((k, i) => { if (kept[i] === null) localStorage.removeItem(k); else localStorage.setItem(k, kept[i]); });
    if (themeBefore) document.documentElement.dataset.theme = themeBefore;
  }
  return checks;
}
