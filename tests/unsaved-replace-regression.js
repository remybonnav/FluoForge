/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Unsaved changes are not lost when another figure replaces the open one (1.0.2). Before, File ▸ New figure…,
   New from template…, Open project…, Open sample figure and a recent project replaced the figure without a word;
   only closing the tab asked. Now MFC_PROJECT.replaceFigure asks first: Save (then go on), Don't save (go on) or
   Cancel (keep the figure). With nothing unsaved, nothing is asked.
   Checked: no question for a saved figure; the dialog (its text, buttons, focus, Esc, Cancel) for New figure, New
   from template, Open sample figure and Open project (file chooser and file input); Don't save; Save, with the
   saved file holding the change; a cancelled save keeps the figure; the text for a figure never saved. */
async function runUnsavedReplaceRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const $ = id => document.getElementById(id);
  const canvas = MFC.getCanvas();
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const until = async (test, what, ms = 15000) => { const end = Date.now() + ms; while (!(await test())) { if (Date.now() > end) throw new Error('Timed out waiting for ' + what); await new Promise(r => setTimeout(r, 30)); } };
  const dismissRecovery = () => document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  const open = async (blob, name) => { await MFC_PROJECT.loadProject(new File([blob], name)); dismissRecovery(); await frame(); await MFC_TIFF.whenIdle(); };
  const reference = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).blob();
  const dialog = () => document.querySelector('.save-changes-modal');
  const docModal = () => document.querySelector('.document-start-modal');
  const image = () => canvas.getObjects().find(o => o.mfcType === 'mfcImage');
  let start;
  /** A change, as moving a panel by hand: the figure now differs from its file. */
  const change = () => { const o = image(); o.set('left', o.left + 10); o.setCoords(); canvas.fire('object:modified', { target: o }); MFC.pushHistory(); };
  const savedPicker = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker'), openPicker = Object.getOwnPropertyDescriptor(window, 'showOpenFilePicker');
  const download = MFC_EXPORT.download;
  const restorePickers = () => {
    for (const [name, d] of [['showSaveFilePicker', savedPicker], ['showOpenFilePicker', openPicker]]) {
      if (d) Object.defineProperty(window, name, d); else delete window[name];
    }
    MFC_EXPORT.download = download;
  };
  try {
    await open(reference, 'reference.mfcproj.zip');
    const name = MFC.getDocProps().name;
    start = image().left;
    assert('A figure just opened has no unsaved changes', !MFC_PROJECT.hasUnsavedChanges());

    // 1. Nothing unsaved: New figure opens its dialog at once, without a question.
    $('btn-new-document').click();
    assert('Nothing unsaved: File ▸ New figure… opens the Create a figure dialog at once, without asking', !!docModal() && !dialog());
    $('m-cancel').click();

    // 2. A change, then New figure: the question comes first, and Cancel keeps the figure.
    change();
    assert('After moving a panel, the figure has unsaved changes', MFC_PROJECT.hasUnsavedChanges());
    $('btn-new-document').click();
    const d = dialog();
    assert('Unsaved changes: New figure asks first, before its own dialog', !!d && !docModal());
    const box = d.querySelector('.modal');
    assert('The question is a modal alert dialog named "Save changes?", with the figure\'s name and what is about to happen',
      box.getAttribute('role') === 'alertdialog' && box.getAttribute('aria-modal') === 'true' && $(box.getAttribute('aria-labelledby')).textContent === 'Save changes?' &&
      $(box.getAttribute('aria-describedby')).textContent === `“${name}” has changes that are not saved. Save them before making a new figure?`,
      $(box.getAttribute('aria-describedby'))?.textContent);
    assert('Its buttons are Don\'t save, Cancel and Save, each with a title; Save has the keyboard focus',
      [...d.querySelectorAll('button')].map(b => b.textContent).join('|') === "Don't save|Cancel|Save" && [...d.querySelectorAll('button')].every(b => b.title) &&
      document.activeElement === $('save-changes-save'));
    $('save-changes-cancel').click(); await frame();
    assert('Cancel: no dialog, no new figure, and the change is still there, unsaved',
      !dialog() && !docModal() && MFC.hasDocument && MFC.getDocProps().name === name && image().left === start + 10 && MFC_PROJECT.hasUnsavedChanges());
    $('btn-new-document').click();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await frame();
    assert('Esc is Cancel', !dialog() && !docModal() && image().left === start + 10);

    // 3. The other commands that replace the figure ask the same question.
    $('btn-new-from-template').click();
    assert('New from template… asks first', dialog()?.textContent.includes('before making a figure from a template?') && !document.querySelector('.template-backdrop'));
    $('save-changes-cancel').click(); await frame();
    assert('Cancel: the template dialog does not open', !dialog() && !document.querySelector('.template-backdrop'));
    $('menu-open-sample').click(); await frame();
    assert('Open sample figure asks first', dialog()?.textContent.includes('before opening the sample figure?'));
    $('save-changes-cancel').click(); await frame(); await new Promise(r => setTimeout(r, 300));
    assert('Cancel: the sample figure does not open', !dialog() && MFC.getDocProps().name === name && image().left === start + 10);
    // Open project…: the file is chosen first (the file chooser needs the click), then the question.
    window.showOpenFilePicker = async () => [{ kind: 'file', name: 'other.fluoforge', getFile: async () => new File([reference], 'other.fluoforge') }];
    $('btn-load-project').click();
    await until(() => dialog(), 'the question after choosing a project');
    assert('Open project… asks once the file is chosen', dialog().textContent.includes('before opening another project?'));
    $('save-changes-cancel').click(); await new Promise(r => setTimeout(r, 300));
    assert('Cancel: the chosen project does not open', !dialog() && image().left === start + 10 && MFC_PROJECT.hasUnsavedChanges());

    // 4. Don't save goes on: a project chosen with the file input (browsers without the file chooser) opens.
    const input = $('project-input'), files = new DataTransfer();
    files.items.add(new File([reference], 'other.fluoforge'));
    input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => dialog(), 'the question after a file chosen with the file input');
    $('save-changes-discard').click();
    await until(() => !MFC_PROJECT.suspended && image() && image().left === start, 'the other project to open');
    dismissRecovery();
    assert('Don\'t save: the chosen project opens, without the change', !dialog() && !MFC_PROJECT.hasUnsavedChanges());
    change();
    $('btn-new-document').click();
    $('save-changes-discard').click();
    await until(() => docModal(), 'the Create a figure dialog');
    $('m-name').value = 'After discard'; $('m-ok').click();
    await until(() => MFC.getDocProps().name === 'After discard' && !docModal(), 'the new figure');
    assert('Don\'t save, then Create: an empty new figure', MFC_PROJECT.captureState().objects.length === 0 && !dialog(), MFC_PROJECT.captureState().objects.length);

    // 5. A figure never saved: the question says so.
    assert('A new empty figure has nothing to save', !MFC_PROJECT.hasUnsavedChanges());
    MFC.addPage(); await frame();
    $('btn-new-document').click();
    assert('A figure never saved: "has not been saved. Save it before making a new figure?"',
      dialog()?.textContent.includes('“After discard” has not been saved. Save it before making a new figure?'), dialog()?.textContent);
    $('save-changes-cancel').click(); await frame();

    // 6. Save: the project is saved first (here downloaded, as in a browser without the file chooser), then New figure.
    await open(reference, 'reference.mfcproj.zip'); change();
    delete window.showSaveFilePicker; if (window.showSaveFilePicker) window.showSaveFilePicker = undefined;
    let saved = null;
    MFC_EXPORT.download = (blob, fileName) => { saved = { blob, fileName }; };
    $('btn-new-document').click();
    $('save-changes-save').click();
    await until(() => docModal(), 'the Create a figure dialog after saving');
    assert('Save: the project is saved, then the Create a figure dialog opens', !!saved && saved.fileName.endsWith('.fluoforge') && !dialog() && !MFC_PROJECT.hasUnsavedChanges(),
      saved && saved.fileName);
    $('m-cancel').click();
    await open(saved.blob, saved.fileName);
    assert('The saved file holds the change', image().left === start + 10, image().left);

    // 7. A save that does not happen (the file chooser cancelled): the figure stays open, unsaved.
    change();
    let asked = 0;
    window.showSaveFilePicker = async () => { asked++; throw new DOMException('The user aborted a request.', 'AbortError'); };
    $('btn-new-document').click();
    $('save-changes-save').click();
    await until(() => !dialog(), 'the question to close');
    await new Promise(r => setTimeout(r, 200));
    assert('Save, then the file chooser cancelled: no new figure, the change is kept, unsaved',
      asked === 1 && !docModal() && image().left === start + 20 && MFC_PROJECT.hasUnsavedChanges(), `${asked} ${!!docModal()} ${image().left}`);
  } finally {
    restorePickers();
    dialog()?.remove(); docModal()?.remove(); dismissRecovery();
  }
  return checks;
}
