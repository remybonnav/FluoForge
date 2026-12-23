/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* P7-T8: templates as files and in this browser (js/ui/template-store.js, js/ui/templates.js).
   - Save as a file… opens the system Save dialog where there is one (name, type), writes the file and says
     where it is; Cancel goes back to the dialog; a failed write is shown; without the dialog it downloads;
   - Save in this browser adds it to My templates, asks before replacing the same name;
   - My templates: first in New from template, newest first, with previews; read again from the database as
     after a reload; the kept template and the file give the same figure; Save as a file… gives the same file;
     Rename and Delete (which asks), with the keyboard; a template that cannot be read stays listed;
   - the warning about clearing the site data, in both dialogs; no storage: said, and files still work;
   - names stay text; titles; the four themes. */
async function runTemplateStoreRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const canvas = MFC.getCanvas(), $ = id => document.getElementById(id);
  const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  const until = async (test, what) => { for (let i = 0; i < 400; i++) { if (await test()) { await MFC_TIFF.whenIdle(); await frame(); return; } await new Promise(r => setTimeout(r, 10)); } throw new Error('Timed out waiting: ' + what); };
  const TU = await import(new URL('js/ui/templates.js', document.baseURI).href);
  const TM = await import(new URL('js/layout/template-model.js', document.baseURI).href);
  const TS = await import(new URL('js/ui/template-store.js', document.baseURI).href);
  const WARNING = 'Templates kept in this browser are deleted if you clear its site data (cache, cookies and site data). Save them as files to keep them.';
  const bytes = await (await fetch('tests/fixtures/reference.mfcproj.zip', { cache: 'no-store' })).arrayBuffer();
  await MFC_PROJECT.loadProject(new File([bytes], 'reference.mfcproj.zip'));
  document.querySelectorAll('.recovery-modal').forEach(m => m.remove());
  await MFC_TIFF.whenIdle();
  const images = canvas.getObjects().filter(o => o.mfcType === 'mfcImage' || o.mfcType === 'mfcVector').length;

  const toasts = [], toast = MFC_UI.toast, download = MFC_EXPORT.download, picker = Object.getOwnPropertyDescriptor(window, 'showSaveFilePicker');
  let downloaded = null, asked = null, written = null, aborted = false, mode = 'save';
  MFC_UI.toast = m => { toasts.push(String(m)); };
  MFC_EXPORT.download = async (blob, name) => { downloaded = { name, text: await blob.text() }; };
  const handle = { kind: 'file', name: 'chosen name.fftemplate.json', createWritable: async () => ({
    write: async blob => { if (mode === 'full') throw new Error('The disk is full.'); written = await blob.text(); }, close: async () => {}, abort: async () => { aborted = true; } }) };
  const withPicker = () => { window.showSaveFilePicker = async options => { asked = options; if (mode === 'cancel') throw new DOMException('The user aborted a request.', 'AbortError'); return handle; }; };
  const dialog = () => document.querySelector('.template-modal'), error = () => dialog().querySelector('.template-footer > .export-error').textContent;
  const items = () => [...document.querySelectorAll('.template-item')], names = () => items().map(i => i.querySelector('strong').textContent);
  const key = (target, k) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const discard = () => $('save-changes-discard')?.click();
  const openFrom = async () => { $('btn-new-from-template').click(); await frame(); discard(); await until(() => dialog() && !/Reading/.test(document.querySelector('.template-mine').textContent), 'the From template dialog'); };
  const openSave = async () => { $('btn-save-template').click(); await until(() => document.querySelector('.template-save-modal'), 'the Save dialog'); };
  /** The figure without what differs from one opening to the next. */
  const figure = () => { const s = MFC_PROJECT.captureState(); return JSON.stringify({ docProps: s.docProps, objects: s.objects }); };
  try {
    withPicker();
    // ================= Save as a file =================
    await openSave();
    assert('Save as template offers Cancel, Save in this browser and Save as a file… (the main button)',
      [...dialog().querySelectorAll('.template-footer > .btn-row button')].map(b => b.textContent).join() === 'Cancel,Save in this browser,Save as a file…' &&
      $('template-save-ok').type === 'submit' && $('template-save-ok').classList.contains('primary-button'));
    assert('It warns that clearing the site data deletes the templates kept in the browser', dialog().querySelector('.template-warning').textContent === WARNING);
    assert('Every button has a title', [...dialog().querySelectorAll('button')].every(b => b.title.length > 5));
    $('template-name').value = 'Four: channels';
    mode = 'cancel'; $('template-save-ok').click();
    await until(() => asked, 'the system Save dialog'); await frame();
    assert('Save as a file… opens the system Save dialog, with the name (safe for a file) and the type', asked.suggestedName === 'Four_ channels.fftemplate.json' &&
      asked.types[0].accept['application/json'].join() === '.fftemplate.json', JSON.stringify(asked));
    assert('Cancelling it goes back to the dialog: nothing saved, no message', dialog() && $('template-name').value === 'Four: channels' && !written && !downloaded && !toasts.length && !error());
    mode = 'full'; $('template-save-ok').click();
    await until(() => error(), 'the error');
    assert('A failed write is shown and the dialog stays; the unfinished file is dropped', error() === 'The disk is full.' && aborted && dialog() && !toasts.length);
    mode = 'save'; $('template-save-ok').click();
    await until(() => !dialog(), 'the file');
    const fileText = written, template = JSON.parse(fileText);
    assert('The file is written and holds no image data', TM.templateProblems(template).length === 0 && template.name === 'Four: channels' && !TM.holdsImageData(template.objects) && !downloaded);
    assert('The message gives the name of the file, as chosen, and says it is on disk', toasts.length === 1 && toasts[0].includes('as a file on disk: chosen name.fftemplate.json, in the folder you chose'), toasts[0]);
    window.showSaveFilePicker = undefined;
    await openSave(); $('template-name').value = 'Four: channels'; $('template-save-ok').click();
    await until(() => downloaded && !dialog(), 'the download');
    assert('Without a system Save dialog it downloads the same file, and says where', downloaded.name === 'Four_ channels.fftemplate.json' && downloaded.text === fileText && /Downloads folder/.test(toasts[1]), toasts[1]);

    // ================= My templates, empty =================
    await openFrom();
    const sections = [...dialog().querySelectorAll('fieldset legend')].map(l => l.textContent);
    assert('New from template: My templates comes first, then the built-ins', sections.join() === 'My templates,Built-in templates', sections.join());
    assert('With none yet, it says how to add one; the first built-in is chosen; the warning is shown', /None yet.*Save in this browser/.test(dialog().querySelector('.template-mine').textContent) &&
      dialog().querySelector('input:checked').value === TM.BUILT_IN[0].id && dialog().querySelector('.template-warning').textContent === WARNING);
    key(dialog(), 'Escape');

    // ================= Save in this browser =================
    await openSave(); $('template-name').value = 'Four: channels'; $('template-save-browser').click();
    await until(() => !dialog(), 'keeping the template');
    assert('Save in this browser keeps it, with the text of its file', (await TS.listTemplates()).length === 1 && (await TS.listTemplates())[0].text === fileText);
    assert('The message says it is in this browser and where to find it', /in this browser.*New from template….*My templates/.test(toasts[2]), toasts[2]);
    await openSave(); $('template-name').value = '  four: CHANNELS '; $('template-save-browser').click();
    await until(() => document.querySelector('.template-ask'), 'the question');
    const question = () => document.querySelector('.template-ask');
    assert('The same name (whatever its case): it asks before replacing, Cancel focused', /already has "Four: channels"\. Replace it\?/.test(question().textContent) && document.activeElement.textContent === 'Cancel' &&
      (await TS.listTemplates())[0].name === 'Four: channels');
    key(document.activeElement, 'Escape');
    assert('Esc takes the question away, not the dialog; nothing is replaced', !question() && dialog() && document.activeElement === $('template-name') && (await TS.listTemplates())[0].name === 'Four: channels');
    $('template-save-browser').click(); await until(question, 'the question');
    $('template-name').value = 'Other'; $('template-name').dispatchEvent(new Event('input', { bubbles: true }));
    assert('Typing another name takes the question away', !question());
    $('template-name').value = 'four: channels'; $('template-save-browser').click(); await until(question, 'the question');
    question().querySelector('.template-ask-yes').click(); await until(() => !dialog(), 'replacing');
    const replaced = await TS.listTemplates();
    assert('Replace replaces it: still one template', replaced.length === 1 && replaced[0].name === 'four: channels');
    await TS.renameTemplate(replaced[0].id, 'Four: channels');

    // ================= The kept template and the file give the same figure =================
    await openFrom();
    const only = items()[0];
    assert('It is listed with its preview and what it holds, chosen and focused', items().length === 1 && only.querySelector('strong').textContent === 'Four: channels' &&
      only.querySelector('svg.template-preview') && only.textContent.includes(`${images} empty frames`) && only.querySelector('input').checked && document.activeElement === only.querySelector('input'));
    $('template-ok').click(); await until(() => !dialog() && MFC.getDocProps().name === 'Four: channels', 'the kept template');
    const fromBrowser = figure();
    await TU.openTemplate(JSON.parse(fileText)); await MFC_TIFF.whenIdle(); await frame();
    assert('A template kept in the browser and its file open as the same figure', figure() === fromBrowser && canvas.getObjects().filter(o => o.mfcType === 'imageFrame').length === images);

    // ================= After a reload: another page reads the same database =================
    const other = document.createElement('iframe'); other.src = location.href; other.style.cssText = 'position:fixed;left:-3000px;width:1200px;height:800px';
    document.body.append(other); await new Promise(r => { other.onload = r; });
    const od = other.contentDocument;
    await until(() => od.getElementById('app-version')?.textContent, 'the second page');
    od.getElementById('btn-new-from-template').click();
    await until(() => od.querySelector('.template-item'), 'My templates in the second page');
    assert('A newly loaded page lists it: it is in the browser, not in the page', od.querySelectorAll('.template-item').length === 1 &&
      od.querySelector('.template-item strong').textContent === 'Four: channels' && (await TS.listTemplates())[0].text === fileText);
    other.remove();

    // ================= The list: order, names, save as a file, rename, delete =================
    await TS.storeTemplate({ ...TM.builtInTemplate('time-series', 300), name: '<img src=x id=hostile-kept>' });
    await TS.storeTemplate({ ...TM.builtInTemplate('comparison-2x3', 300), name: 'Newest' });
    await openFrom();
    assert('Newest first; names are text, never markup', names().join('|') === 'Newest|<img src=x id=hostile-kept>|Four: channels' && !$('hostile-kept'), names().join('|'));
    assert('Each has Save as a file…, Rename and Delete, with titles and names for screen readers', items().every((item, i) => [...item.querySelectorAll('.template-actions button')].map(b => b.textContent).join() === 'Save as a file…,Rename,Delete' &&
      [...item.querySelectorAll('.template-actions button')].every(b => b.title.includes(names()[i]) && b.getAttribute('aria-label').includes(names()[i]))));
    withPicker(); written = null; asked = null;
    items()[2].querySelector('.template-mine-save').click(); await until(() => written, 'the file from My templates');
    assert('Save as a file… from My templates gives the same file; the dialog stays open', written === fileText && asked.suggestedName === 'Four_ channels.fftemplate.json' && dialog() && document.activeElement === items()[2].querySelector('.template-mine-save'));

    items()[2].querySelector('.template-mine-rename').click();
    let input = question().querySelector('input');
    assert('Rename asks for the name in place, the old one selected', document.activeElement === input && input.value === 'Four: channels' && items()[2].querySelector('.template-actions').hidden);
    input.value = 'newest'; key(input, 'Enter'); await until(() => question().querySelector('.export-error').textContent, 'the error');
    assert('A name already used is refused, in place', /already has "Newest"/.test(question().querySelector('.export-error').textContent) && names()[2] === 'Four: channels' && dialog());
    input.value = '  '; key(input, 'Enter'); await until(() => /Give the template a name/.test(question().querySelector('.export-error').textContent), 'the error');
    checks.push('An empty name is refused');
    key(input, 'Escape');
    assert('Esc leaves the name and the dialog', !question() && dialog() && names()[2] === 'Four: channels' && document.activeElement === items()[2].querySelector('.template-mine-rename'));
    items()[2].querySelector('.template-mine-rename').click(); input = question().querySelector('input'); input.value = 'Renamed'; key(input, 'Enter');
    await until(() => names()[2] === 'Renamed', 'the new name');
    const renamed = (await TS.listTemplates())[2];
    assert('Enter renames it, its figure and its file, and keeps its place; the choice made stays', renamed.template.name === 'Renamed' && renamed.template.docProps.name === 'Renamed' &&
      dialog().querySelector('input:checked').closest('.template-item') === items()[0] && document.activeElement === items()[2].querySelector('.template-mine-rename'));

    items()[0].querySelector('.template-mine-delete').click();
    assert('Delete asks first, Cancel focused', /Delete "Newest" from this browser\?/.test(question().textContent) && document.activeElement.textContent === 'Cancel' && (await TS.listTemplates()).length === 3);
    question().querySelector('.template-ask-cancel').click();
    assert('Cancel keeps it', !question() && (await TS.listTemplates()).length === 3 && document.activeElement === items()[0].querySelector('.template-mine-delete'));
    items()[0].querySelector('.template-mine-delete').click(); question().querySelector('.template-ask-yes').click();
    await until(() => items().length === 2, 'the deletion');
    assert('Delete removes it; the keyboard stays in the list and a template is still chosen', (await TS.listTemplates()).length === 2 && !names().includes('Newest') &&
      document.activeElement === items()[0].querySelector('.template-mine-delete') && dialog().querySelectorAll('input[name="template"]:checked').length === 1);
    const modal = dialog().getBoundingClientRect(), create = $('template-ok').getBoundingClientRect();
    dialog().scrollTop = 0;
    assert('Create stays in sight while the list scrolls', dialog().scrollHeight > dialog().clientHeight && create.bottom <= modal.bottom && create.top > modal.top);
    key(dialog(), 'Escape');

    // ================= A template that cannot be read =================
    await TS.storeTemplate({ ...TM.builtInTemplate('z-series', 300), name: 'From the future', version: 99 });
    await openFrom();
    const bad = items()[0];
    assert('A template from a newer version stays listed, with the reason, and cannot be chosen or renamed', bad.querySelector('strong').textContent === 'From the future' && /Cannot be opened:.*newer FluoForge/.test(bad.textContent) &&
      bad.querySelector('input').disabled && bad.querySelector('.template-mine-rename').disabled && dialog().querySelector('input:checked').closest('.template-item') === items()[1]);
    written = null; bad.querySelector('.template-mine-save').click(); await until(() => written, 'its file');
    assert('…but can be saved as a file, as it is, and deleted', JSON.parse(written).version === 99 && !bad.querySelector('.template-mine-delete').disabled);

    // ================= Themes and the keyboard =================
    items()[1].querySelector('.template-mine-delete').click();
    const luminance = rgb => { const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contrast = (x, y) => { const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
    const theme = document.documentElement.dataset.theme, ratios = [];
    for (const t of ['light', 'sage', 'dark', 'slate']) {
      document.documentElement.dataset.theme = t;
      const panel = getComputedStyle(dialog()).backgroundColor, w = getComputedStyle(dialog().querySelector('.template-warning'));
      ratios.push(contrast(w.color, w.backgroundColor), contrast(getComputedStyle(question().querySelector('p')).color, panel), contrast(getComputedStyle(bad.querySelector('.hint')).color, panel));
    }
    if (theme) document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme;
    assert('The warning, the question and the reasons are readable in all four themes (contrast ≥ 4.5)', ratios.every(r => r >= 4.5), ratios.map(r => r.toFixed(1)).join());
    key(document.activeElement, 'Escape');
    $('template-ok').focus(); $('template-ok').focus(); key($('template-ok'), 'Tab');
    assert('Tab from the last button goes to the first control of My templates that can be used', document.activeElement === bad.querySelector('.template-mine-save'));
    key(dialog(), 'Escape');

    // ================= No storage =================
    const idb = Object.getOwnPropertyDescriptor(window, 'indexedDB');
    await TS.closeTemplateStore();
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
    try {
      await openSave(); await until(() => $('template-save-browser').disabled, 'the reason');
      assert('Without storage, Save in this browser is greyed and the dialog says why; Save as a file… still works', /cannot be kept in this browser/.test($('template-save-browser').title) &&
        /cannot be kept in this browser.*Save this one as a file/.test(dialog().querySelector('.template-warning').textContent) && !$('template-save-ok').disabled);
      key(dialog(), 'Escape');
      await openFrom();
      assert('…and New from template says so, with the built-ins as before', /cannot be kept in this browser/.test(dialog().querySelector('.template-mine').textContent) && dialog().querySelectorAll('.template-choice').length === 5);
      key(dialog(), 'Escape');
    } finally { if (idb) Object.defineProperty(window, 'indexedDB', idb); else delete window.indexedDB; }
    assert('When the storage is back, the templates are too', (await TS.listTemplates()).length === 3);
  } finally {
    MFC_UI.toast = toast; MFC_EXPORT.download = download;
    if (picker) Object.defineProperty(window, 'showSaveFilePicker', picker); else delete window.showSaveFilePicker;
    document.querySelectorAll('.template-backdrop').forEach(b => b.remove());
    for (const t of await TS.listTemplates()) await TS.deleteTemplate(t.id);
  }
  return checks;
}
