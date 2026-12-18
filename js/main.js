/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/*
 * main.js — app bootstrap & UI wiring
 */

const MFC_UI = (function () {
  const themeIds = ['light', 'sage', 'dark', 'slate'];
  let focusedPanel = null;
  /** Shows a theme; a theme the user chose is remembered. Until then the system's light or dark setting is followed (P4-T7). */
  function applyTheme(theme, { save = true } = {}) {
    if (!themeIds.includes(theme)) theme = 'light';
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('[data-theme-value]').forEach(item => item.setAttribute('aria-checked', String(item.dataset.themeValue === theme)));
    if (save) try { localStorage.setItem('fluoforge-theme', theme); } catch (_) { /* Preferences are optional. */ }
  }
  const systemDark = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  const systemTheme = () => (systemDark && systemDark.matches ? 'slate' : 'light');
  // Panels only collapse/expand through their own toggle (or Collapse all). The chosen state is
  // remembered per panel; selection never changes it. Where each panel is (in the Inspector, kept open
  // on the left or at the top of Properties) is js/ui/dock.js's (P4-T1).
  const COLLAPSED_KEY = 'fluoforge-collapsed-panels';
  function readCollapsed() {
    try { return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]')); }
    catch (_) { return new Set(); }
  }
  function setPanelExpanded(panel, expanded, remember = true) {
    panel.querySelector('.panel-body').hidden = !expanded;
    panel.querySelector('.panel-toggle').setAttribute('aria-expanded', String(expanded));
    if (!remember) return;
    const collapsed = readCollapsed();
    if (expanded) collapsed.delete(panel.id); else collapsed.add(panel.id);
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed])); } catch (_) { /* Preferences are optional. */ }
  }
  const icon = (name, cls = 'icon') => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true'); use.setAttribute('href', '#' + name); svg.append(use); return svg;
  };
  function initInspector() {
    let savedTheme;
    try { savedTheme = localStorage.getItem('fluoforge-theme'); } catch (_) { /* Use system theme. */ }
    applyTheme(savedTheme || systemTheme(), { save: false });
    // No theme chosen yet: follow the system when its setting changes.
    if (systemDark) systemDark.addEventListener('change', () => {
      let chosen = null;
      try { chosen = localStorage.getItem('fluoforge-theme'); } catch (_) { /* Use system theme. */ }
      if (!chosen) applyTheme(systemTheme(), { save: false });
    });
    const collapsed = readCollapsed();
    document.querySelectorAll('.panel').forEach(panel => {
      const heading = panel.querySelector(':scope > h3');
      const body = document.createElement('div'); body.className = 'panel-body'; body.id = panel.id + '-body';
      Array.from(panel.childNodes).filter(child => child !== heading).forEach(child => body.append(child));
      const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'panel-toggle';
      const title = document.createElement('span'); title.className = 'panel-title';
      while (heading.firstChild) title.append(heading.firstChild);
      toggle.append(title, icon('i-chevron', 'icon icon-small panel-chevron'));
      toggle.setAttribute('aria-controls', body.id);
      toggle.title = 'Collapse or expand this section';
      heading.append(toggle);
      const head = document.createElement('div'); head.className = 'panel-head';
      panel.prepend(head); head.append(heading); panel.append(body);
      setPanelExpanded(panel, !collapsed.has(panel.id), false);
      toggle.addEventListener('click', () => setPanelExpanded(panel, body.hidden));
    });
    document.getElementById('inspector-collapse-all').addEventListener('click', () => {
      document.querySelectorAll('#side-panel .panel').forEach(panel => setPanelExpanded(panel, false));
    });
    for (const id of ['side-panel', 'left-dock', 'dock-flyout']) document.getElementById(id).addEventListener('focusin', event => {
      const panel = event.target.closest('.panel');
      if (panel) highlightPanel(panel);
    });
    document.dispatchEvent(new CustomEvent('mfc:panels-built')); // js/ui/dock.js: title-bar buttons, drag and drop, the tabs, the left side
    updateDocumentState(false);
  }
  /** A section's title for the Inspector header. */
  function panelTitle(panel) {
    return panel.querySelector('.panel-toggle').textContent.trim();
  }
  /** Visual emphasis only: never reorders, resizes, scrolls, opens or closes a panel. */
  function highlightPanel(panel) {
    document.querySelectorAll('.panel').forEach(item => {
      item.classList.toggle('panel-focused', item === panel);
    });
    focusedPanel = panel.id;
    document.getElementById('inspector-context').textContent = panelTitle(panel);
    document.dispatchEvent(new CustomEvent('mfc:panel-focus', { detail: panel.id })); // js/ui/dock.js
  }
  function focusPanel(id, force = false) {
    const panel = document.getElementById(id);
    if (!panel || panel.classList.contains('hidden')) return;
    if (focusedPanel === id && !force) {
      // The same section, for another object (image A, then image B): its title has changed with it.
      document.getElementById('inspector-context').textContent = panelTitle(panel);
      return;
    }
    highlightPanel(panel);
    // Only an explicit request (Grid, Letters, Review…) or choosing a tool (force 'tool', P7-T1) shows, opens and
    // reveals a panel: its tab, or its place on the left when that side shows icons. A tool's panel is opened for
    // now only: the folded state chosen with its title is kept for next time. The keyboard focus does not move.
    // Only an explicit request opens the Inspector drawer of a narrow window (js/ui/tablet.js): a tool's panel is
    // shown there when the drawer is opened, which leaves the canvas free to draw with the tool.
    if (force) {
      document.dispatchEvent(new CustomEvent(force === 'tool' ? 'mfc:show-tool-panel' : 'mfc:show-panel', { detail: id }));
      setPanelExpanded(panel, true, force !== 'tool');
      panel.scrollIntoView({ block: 'nearest' });
    }
  }
  /** The panel of the tool or of the selected object gets the emphasis; `force` also shows it (see focusPanel). */
  function focusSelection(object, tool, force = false) {
    const tools = {crop:'panel-crop',text:'panel-text',scalebar:'panel-scalebar',shape:'panel-shape',path:'panel-path',freehand:'panel-path',inset:'panel-inset',legend:'panel-legend',annotate:'panel-annotate'};
    let panel = tool !== 'select' ? tools[tool] : null;
    if (!panel && object) {
      panel = object.mfcShapeKind === 'path' ? 'panel-path' : object.type === 'textbox' ? 'panel-text' :
        ({mfcImage:'panel-channels',mfcVector:'panel-plot',text:'panel-text',scalebar:'panel-scalebar',shape:'panel-shape',insetContour:'panel-inset',layoutGrid:'panel-grid'})[object.mfcType] || null;
    }
    const shown = panel && document.getElementById(panel) && !document.getElementById(panel).classList.contains('hidden');
    if (shown) focusPanel(panel, force);
    else {
      // No section shows this object (or it is hidden in this tool): the title names the object itself, never the previous one.
      document.querySelectorAll('.panel-focused').forEach(item => item.classList.remove('panel-focused'));
      focusedPanel = null;
      document.dispatchEvent(new CustomEvent('mfc:panel-focus', { detail: null }));
      const label = document.getElementById('sel-label');
      document.getElementById('inspector-context').textContent = object ? (label && label.textContent) || 'Selection' : MFC.hasDocument ? 'Select an object or tool' : 'No document open';
    }
  }
  function updateDocumentState(open) {
    document.body.classList.toggle('document-open', open);
    document.getElementById('workspace-empty').hidden = open;
    document.querySelectorAll('[data-requires-document]').forEach(element => { element.disabled = !open; });
    if (!open) document.getElementById('inspector-context').textContent = 'No document open';
    refreshDocTitle();
  }
  /** The figure's name in the menu bar, and its page size and save state in the tooltip. */
  function refreshDocTitle() {
    const props = MFC.getDocProps(), box = document.getElementById('doc-title');
    document.getElementById('doc-title-name').textContent = MFC.hasDocument && props ? props.name || 'Untitled Figure' : 'No figure open';
    const n = v => String(Number((+v).toFixed(2)));
    box.title = MFC.hasDocument && props ? `${props.name || 'Untitled Figure'}: ${n(props.width)} × ${n(props.height)} ${props.unit || 'px'} at ${props.dpi} dpi, ` +
      `${MFC.pageCount()} page${MFC.pageCount() > 1 ? 's' : ''}. ${document.getElementById('project-status').textContent}` : 'No figure open';
  }

  // ---- Document settings: one dialog in the page (index.html), opened from File ▸ Document settings… ----
  let docSettingsOpener = null;
  function openDocumentSettings() {
    const backdrop = document.getElementById('docprops-dialog');
    if (!MFC.hasDocument || !backdrop.hidden) return;
    syncDocPropsPanel(MFC.getDocProps());
    const active = document.activeElement;
    docSettingsOpener = active && active !== document.body && !active.closest('.menu-list') ? active : document.getElementById('menu-file');
    backdrop.hidden = false; backdrop.classList.add('modal-backdrop');
    document.getElementById('doc-name').focus();
  }
  function closeDocumentSettings() {
    const backdrop = document.getElementById('docprops-dialog');
    if (backdrop.hidden) return;
    backdrop.hidden = true; backdrop.classList.remove('modal-backdrop');
    if (docSettingsOpener && docSettingsOpener.isConnected) docSettingsOpener.focus();
    docSettingsOpener = null;
  }
  // ---- messages (P6-T1): in the middle of the window, large; information for 5 s, warnings until closed ----
  const MESSAGE_MS = 5000, KEPT_WARNINGS = 3;
  let toastTimer;
  /** Closes a message box: the latest message's box is hidden (it is used again), a kept warning removed. */
  function closeMessage(box) {
    if (!box) return;
    if (box.id === 'toast-box') { clearTimeout(toastTimer); box.classList.add('hidden'); }
    else box.remove();
  }
  /** Connects a box's closing: a click on it or on its button. */
  function closable(box) {
    box.addEventListener('click', () => closeMessage(box));
  }
  /** A warning still open when a newer message comes: kept above it, until closed. */
  function keepWarning(text) {
    const stack = document.getElementById('message-stack'), latest = document.getElementById('toast-box');
    const box = latest.cloneNode(true);
    box.removeAttribute('id'); box.classList.add('message-kept');
    const p = box.querySelector('.message-text'); p.removeAttribute('id'); p.textContent = text;
    closable(box);
    stack.insertBefore(box, latest);
    const kept = stack.querySelectorAll('.message-kept');
    for (let i = 0; i < kept.length - KEPT_WARNINGS; i++) kept[i].remove();
  }
  /**
   * Shows a message in the middle of the window. kind 'info' (the default) closes after 5 s; 'warning' stays until
   * it is closed (a click on it, its × or Esc), and a newer message does not hide it. The focus never moves.
   */
  function toast(msg, { kind = 'info' } = {}) {
    const box = document.getElementById('toast-box'), text = document.getElementById('toast');
    if (!box || !text) return;
    if (!box.classList.contains('hidden') && box.dataset.kind === 'warning' && text.textContent) keepWarning(text.textContent);
    const warning = kind === 'warning';
    text.textContent = msg;
    box.dataset.kind = warning ? 'warning' : 'info';
    box.querySelector('.message-kind').hidden = !warning;
    box.setAttribute('role', warning ? 'alert' : 'status');
    box.setAttribute('aria-live', warning ? 'assertive' : 'polite');
    box.classList.remove('hidden');
    clearTimeout(toastTimer);
    if (!warning) toastTimer = setTimeout(() => closeMessage(box), MESSAGE_MS);
  }
  /** Esc closes the latest message shown (the figure's own Esc still works). */
  function installMessages() {
    const box = document.getElementById('toast-box');
    if (!box || box.__ff) return;
    box.__ff = true;
    closable(box);
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const latest = document.getElementById('toast-box');
      if (latest && !latest.classList.contains('hidden')) { closeMessage(latest); return; }
      const kept = document.querySelectorAll('#message-stack .message-kept');
      if (kept.length) closeMessage(kept[kept.length - 1]);
    });
  }

  let savingBackdrop = null;
  /** Shows an in-page "Saving…" dialog (a normal DOM overlay, not a native browser popup) so a slow save on a large project doesn't look like the app has frozen. */
  function showSavingDialog(message) {
    if (savingBackdrop) { savingBackdrop.querySelector('.saving-msg').textContent = message || 'Saving…'; return; }
    savingBackdrop = document.createElement('div');
    savingBackdrop.className = 'modal-backdrop';
    savingBackdrop.innerHTML = `
      <div class="modal saving-modal">
        <div class="spinner"></div>
        <p class="saving-msg">${message || 'Saving…'}</p>
      </div>`;
    document.body.appendChild(savingBackdrop);
  }
  function hideSavingDialog() {
    if (savingBackdrop) { savingBackdrop.remove(); savingBackdrop = null; }
    hideWaiting(); // an error reported during a slow action must not leave the screen blocked either (P6-T2)
  }

  // ---- "please wait" (P6-T2): the Saving dialog's look, for actions that last more than half a second ----
  const WAIT_AFTER_MS = 500;
  const waits = []; // the actions waited for, the latest last
  let waitTimer = 0, waitBackdrop = null;
  function showWaiting() {
    waitTimer = 0;
    if (!waits.length) return;
    if (!waitBackdrop) {
      waitBackdrop = document.createElement('div');
      waitBackdrop.className = 'modal-backdrop waiting-backdrop';
      const box = document.createElement('div'), spinner = document.createElement('div'), text = document.createElement('p');
      box.className = 'modal saving-modal waiting-modal'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
      spinner.className = 'spinner'; text.className = 'saving-msg waiting-msg';
      box.append(spinner, text); waitBackdrop.append(box);
      document.body.append(waitBackdrop);
    }
    waitBackdrop.querySelector('.waiting-msg').textContent = waits[waits.length - 1].label; // a file's name: text, never HTML
  }
  function hideWaiting() {
    waits.length = 0;
    clearTimeout(waitTimer); waitTimer = 0;
    if (waitBackdrop) { waitBackdrop.remove(); waitBackdrop = null; }
  }
  /**
   * Runs `work` (a function, or a promise) and, when it is still running after half a second, shows `label` (as
   * "Opening cells.tif…") with a spinner until it ends. Quick actions show nothing. Several at once show the latest.
   * Resolves or rejects as `work` does.
   */
  async function whileWaiting(label, work) {
    const entry = { label: String(label) };
    waits.push(entry);
    if (waitBackdrop) showWaiting();
    else if (!waitTimer) waitTimer = setTimeout(showWaiting, WAIT_AFTER_MS);
    try { return await (typeof work === 'function' ? work() : work); }
    finally {
      const at = waits.indexOf(entry);
      if (at >= 0) waits.splice(at, 1);
      if (!waits.length) hideWaiting();
      else if (waitBackdrop) showWaiting();
    }
  }

  /** Page navigator (top bar) and page count (Document panel) follow the document's pages. */
  function refreshPageControls() {
    const count = MFC.hasDocument ? MFC.pageCount() : 1;
    const nav = document.getElementById('page-nav');
    nav.replaceChildren(...Array.from({ length: count }, (_, i) => new Option('Page ' + (i + 1) + ' / ' + count, String(i))));
    nav.hidden = count < 2;
    document.getElementById('doc-pages-count').textContent = String(count);
    document.getElementById('doc-remove-page').disabled = count < 2;
  }

  installMessages(); // the message area is in the page before this script (index.html)
  return { toast, showSavingDialog, hideSavingDialog, whileWaiting, initInspector, applyTheme, setPanelExpanded,
    focusPanel, focusSelection, updateDocumentState, refreshPageControls, refreshDocTitle, openDocumentSettings, closeDocumentSettings };
})();

function showDocPropsModal(onConfirm) {
  if (document.querySelector('.document-start-modal')) return;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop document-start-modal';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="create-document-title">
      <h2 id="create-document-title">Create a figure</h2>
      <label class="modal-field">Project name
        <input type="text" id="m-name" value="Untitled Figure">
      </label>
      <label class="modal-field" title="A journal's figure sizes and text limits (presets/journals.json); the figure check uses its limits">Journal
        <select id="m-journal"><option value="">None (free size)</option></select>
      </label>
      <label class="modal-field" title="One of the journal's figure widths; it fills in the width and height below">Width preset
        <select id="m-preset" disabled></select>
      </label>
      <p id="m-preset-info" class="hint modal-info" role="status"></p>
      <label class="modal-field">Width
        <input type="number" id="m-width" value="21" step="any">
      </label>
      <label class="modal-field">Height
        <input type="number" id="m-height" value="14.8" step="any">
      </label>
      <label class="modal-field">Unit
        <select id="m-unit" class="modal-narrow">
          <option value="mm">mm</option>
          <option value="cm" selected>cm</option>
          <option value="in">inches</option>
          <option value="px">pixels</option>
        </select>
      </label>
      <label class="modal-field">DPI
        <input type="number" id="m-dpi" value="300" step="1">
      </label>
      <label class="modal-field">Pages
        <input type="number" id="m-pages" value="1" min="1" max="50" step="1">
      </label>
      <p id="m-error" class="storage-error" role="alert"></p>
      <div class="btn-row"><button id="m-cancel">Cancel</button><button id="m-ok">Create Document</button></div>
    </div>`;
  document.body.appendChild(backdrop);
  document.getElementById('m-ok').addEventListener('click', () => {
    const props = {
      name: document.getElementById('m-name').value.trim() || 'Untitled Figure',
      width: parseFloat(document.getElementById('m-width').value),
      height: parseFloat(document.getElementById('m-height').value),
      unit: document.getElementById('m-unit').value,
      dpi: parseInt(document.getElementById('m-dpi').value, 10),
      pages: Math.min(50, Math.max(1, parseInt(document.getElementById('m-pages').value, 10) || 1))
    };
    const preset = backdrop.journalPreset && backdrop.journalPreset();
    if (preset) props.journalPreset = preset;
    const pixels = MFC.docPropsToPixels(props);
    if (!Number.isFinite(pixels.width + pixels.height) || pixels.width < 1 || pixels.height < 1 || !(props.dpi > 0)) {
      document.getElementById('m-error').textContent = 'Enter a positive width, height, and DPI.'; return;
    }
    onConfirm(props).then(() => backdrop.remove()).catch(error => {
      document.getElementById('m-error').textContent = error.message;
    });
  });
  document.getElementById('m-cancel').addEventListener('click', () => backdrop.remove());
  backdrop.addEventListener('keydown', event => { if (event.key === 'Escape') backdrop.remove(); });
  backdrop.ready = import(new URL('js/ui/journal-choice.js', document.baseURI).href).then(m => m.attachJournalChoice(backdrop));
  document.getElementById('m-name').focus();
}

/* About dialog: copyright, licence, the running version's source, and how to support FluoForge. */
const FLUOFORGE_REPO = 'https://github.com/remybonnav/FluoForge';
function showAboutDialog() {
  if (document.querySelector('.about-backdrop')) return;
  const version = MFC.getAppVersion();
  const active = document.activeElement;
  const opener = active && active !== document.body ? active : document.getElementById('brand-about');
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop about-backdrop';
  backdrop.innerHTML = `
    <div class="modal about-modal" role="dialog" aria-modal="true" aria-labelledby="about-title" aria-describedby="about-licence">
      <h2 id="about-title"><img src="assets/FluoForge-app-icons/fluoforge-icon-small.svg" alt="">FluoForge</h2>
      <p class="about-dim">Version <span id="about-version"></span></p>
      <p>Copyright (C) 2026 Remy Bonnavion</p>
      <p id="about-licence">Licensed under the <a href="LICENSE" target="_blank" rel="noopener">Apache License 2.0</a>.</p>
      <p class="about-dim">FluoForge is provided "as is", without warranties or conditions of any kind. You may use, modify and redistribute it under the terms of that licence.</p>
      <ul>
        <li><a id="about-source" target="_blank" rel="noopener">Source code</a></li>
        <li><a id="about-support" href="https://github.com/remybonnav/FluoForge#support-fluoforge" target="_blank" rel="noopener" title="Support FluoForge on Ko-fi, fund a feature or an integration, or work with its author">Support FluoForge</a></li>
        <li><a href="THIRD-PARTY-NOTICES.md" target="_blank" rel="noopener">Third-party notices</a></li>
      </ul>
      <div class="btn-row"><button type="button" id="about-close">Close</button></div>
    </div>`;
  backdrop.querySelector('#about-version').textContent = 'v' + version;
  backdrop.querySelector('#about-source').href = FLUOFORGE_REPO + '/tree/v' + encodeURIComponent(version);
  const close = () => { backdrop.remove(); if (opener && opener.focus) opener.focus(); };
  backdrop.querySelector('#about-close').addEventListener('click', close);
  backdrop.addEventListener('click', event => { if (event.target === backdrop) close(); });
  backdrop.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    // Keep keyboard focus inside the dialog while it is open.
    const items = [...backdrop.querySelectorAll('a[href], button')];
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  document.body.appendChild(backdrop);
  backdrop.querySelector('#about-close').focus();
}

function syncDocPropsPanel(props) {
  document.getElementById('doc-name').value = props.name || 'Untitled Figure';
  document.getElementById('doc-width').value = props.width;
  document.getElementById('doc-height').value = props.height;
  document.getElementById('doc-unit').value = props.unit;
  document.getElementById('doc-dpi').value = props.dpi;
  updateDocPixelPreview();
  MFC_UI.refreshPageControls();
  MFC_UI.refreshDocTitle();
}

function updateDocPixelPreview() {
  const props = {
    width: parseFloat(document.getElementById('doc-width').value),
    height: parseFloat(document.getElementById('doc-height').value),
    unit: document.getElementById('doc-unit').value,
    dpi: parseInt(document.getElementById('doc-dpi').value, 10)
  };
  const px = MFC.docPropsToPixels(props);
  document.getElementById('doc-pixel-preview').textContent = `= ${px.width} × ${px.height} px at ${props.dpi} DPI`;
}

window.addEventListener('DOMContentLoaded', async () => {
  await document.fonts.load('24px "Liberation Sans"');
  MFC_UI.initInspector();
  MFC.init();
  document.getElementById('app-version').textContent = 'v' + MFC.getAppVersion();
  document.getElementById('doc-version-info').textContent = 'Created with v' + MFC.getAppVersion() + '.';
  document.getElementById('brand-about').addEventListener('click', showAboutDialog);
  MFC.refreshLayersPanel();

  syncDocPropsPanel(MFC.getDocProps());
  const createDocument = () => MFC_PROJECT.replaceFigure('making a new figure', () => showDocPropsModal(props => MFC_PROJECT.createProject(props)));
  document.getElementById('btn-new-document').addEventListener('click', createDocument);
  document.getElementById('empty-create-document').addEventListener('click', createDocument);
  document.getElementById('empty-open-project').addEventListener('click', () => MFC_PROJECT.pickAndLoadProject());

  MFC_AUTOSAVE.init();
  document.getElementById('btn-versions').addEventListener('click', MFC_PROJECT.showVersions);

  // ---- document properties panel ----
  document.getElementById('doc-name').addEventListener('input', (e) => { MFC.setDocName(e.target.value); MFC_UI.refreshDocTitle(); });
  ['doc-width', 'doc-height', 'doc-unit', 'doc-dpi'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateDocPixelPreview);
  });
  document.getElementById('doc-apply').addEventListener('click', () => {
    const props = {
      ...MFC.getDocProps(), // keeps other document fields, such as dismissed figure checks
      name: document.getElementById('doc-name').value.trim() || 'Untitled Figure',
      width: parseFloat(document.getElementById('doc-width').value),
      height: parseFloat(document.getElementById('doc-height').value),
      unit: document.getElementById('doc-unit').value,
      dpi: parseInt(document.getElementById('doc-dpi').value, 10),
      pages: MFC.pageCount()
    };
    MFC.applyDocProps(props);
    MFC.pushHistory();
    MFC_UI.refreshDocTitle();
    MFC_UI.closeDocumentSettings();
  });
  const docSettings = document.getElementById('docprops-dialog');
  document.getElementById('docprops-close').addEventListener('click', MFC_UI.closeDocumentSettings);
  document.getElementById('docprops-close-x').addEventListener('click', MFC_UI.closeDocumentSettings);
  docSettings.addEventListener('click', event => { if (event.target === docSettings) MFC_UI.closeDocumentSettings(); });
  docSettings.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); MFC_UI.closeDocumentSettings(); return; }
    if (event.key !== 'Tab') return;
    // Keep keyboard focus inside the dialog while it is open.
    const items = [...docSettings.querySelectorAll('input, select, button')].filter(item => !item.disabled && item.offsetParent !== null);
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  new MutationObserver(() => MFC_UI.refreshDocTitle()).observe(document.getElementById('project-status'), { childList: true, characterData: true, subtree: true });
  document.getElementById('doc-add-page').addEventListener('click', () => MFC.addPage());
  document.getElementById('btn-add-page').addEventListener('click', () => MFC.addPage());
  document.getElementById('doc-remove-page').addEventListener('click', () => MFC.removeLastPage());
  document.getElementById('page-nav').addEventListener('change', e => MFC.scrollToPage(parseInt(e.target.value, 10) || 0));

  // Closing or reloading the tab with unsaved work asks for confirmation (the browser
  // shows its own "Leave site?" dialog; recovery drafts are a fallback, not a save).
  window.addEventListener('beforeunload', event => {
    if (!MFC_PROJECT.hasUnsavedChanges()) return;
    event.preventDefault();
    event.returnValue = '';
  });
  document.getElementById('btn-docprops').addEventListener('click', () => MFC_UI.openDocumentSettings());

  // ---- toolbar tools ----
  document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => MFC.setTool(btn.dataset.tool));
  });

  // ---- undo/redo ----
  document.getElementById('btn-duplicate').addEventListener('click', MFC.duplicateSelection);
  document.getElementById('btn-undo').addEventListener('click', MFC.undo);
  document.getElementById('btn-redo').addEventListener('click', MFC.redo);

  // ---- import ----
  const fileInput = document.getElementById('file-input');
  document.getElementById('btn-import').addEventListener('click', () => fileInput.click());
  // With no figure open, the files make a new figure that fits them (js/ui/first-run.js, P4-T3).
  const importOrStart = files => {
    if (MFC.hasDocument) MFC.importFiles(files);
    else document.dispatchEvent(new CustomEvent('mfc:files-without-document', { detail: Array.from(files) }));
  };
  fileInput.addEventListener('change', (e) => { importOrStart(e.target.files); fileInput.value = ''; });

  const canvasWrap = document.getElementById('canvas-wrap');
  const dropHint = document.getElementById('drop-hint');
  ['dragenter', 'dragover'].forEach(evt => canvasWrap.addEventListener(evt, (e) => {
    e.preventDefault(); dropHint.classList.remove('hidden');
  }));
  ['dragleave', 'drop'].forEach(evt => canvasWrap.addEventListener(evt, (e) => {
    e.preventDefault(); dropHint.classList.add('hidden');
  }));
  canvasWrap.addEventListener('drop', (e) => {
    if (e.dataTransfer.files && e.dataTransfer.files.length) importOrStart(e.dataTransfer.files);
  });

  // ---- export menu (opened and closed by js/ui/menubar.js) ----
  const exportMenu = document.getElementById('export-menu');
  exportMenu.querySelectorAll('button[data-export]').forEach(b => b.addEventListener('click', () => {
    exportMenu.classList.add('hidden');
    if (b.dataset.export === 'tiff') MFC_EXPORT.exportTIFF();
    if (b.dataset.export === 'svg') MFC_EXPORT.exportSVG();
    if (b.dataset.export === 'pdf') MFC_EXPORT.exportPDF();
    if (b.dataset.export === 'png') MFC_EXPORT.exportPNG();
    if (b.dataset.export === 'dialog') import(new URL('js/ui/export-dialog.js', document.baseURI).href).then(m => m.showExportDialog());
    if (b.dataset.export === 'panels') import(new URL('js/ui/export-panels.js', document.baseURI).href).then(m => m.exportPanels());
    if (b.dataset.export === 'report') import(new URL('js/ui/figure-report.js', document.baseURI).href).then(m => m.showReportDialog());
  }));

  // ---- project save/load ----
  // "Save Project": first time this session it prompts for a location (on
  // browsers that support the File System Access API); every click after
  // that overwrites the same file directly — fast, no new download each time.
  document.getElementById('btn-save-project').addEventListener('click', () => MFC_PROJECT.saveProject(false));

  // "Save As": always prompts for a new file/location and switches future
  // "Save Project" clicks to target that new file.
  const saveAsBtn = document.getElementById('btn-save-project-as');
  if (saveAsBtn) saveAsBtn.addEventListener('click', () => MFC_PROJECT.saveProject(true));

  // "Load Project": tries the native file picker (and remembers the picked
  // file so Save Project overwrites it going forward); falls back to the
  // plain <input type="file"> below on browsers without that API.
  const projInput = document.getElementById('project-input');
  document.getElementById('btn-load-project').addEventListener('click', () => MFC_PROJECT.pickAndLoadProject());
  projInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) MFC_PROJECT.replaceFigure('opening another project', () => MFC_PROJECT.loadProject(file)).catch(error => MFC_UI.toast(error.message));
    projInput.value = '';
  });

  // ---- crop panel ----
  document.getElementById('crop-width').addEventListener('input', () => MFC.applyCropFieldsToRect());
  document.getElementById('crop-height').addEventListener('input', () => MFC.applyCropFieldsToRect());
  document.getElementById('crop-mode-rect').addEventListener('click', () => MFC.setCropAspectMode('rect'));
  document.getElementById('crop-mode-square').addEventListener('click', () => MFC.setCropAspectMode('square'));

  // ---- shape panel ----
  document.querySelectorAll('[data-shape-kind]').forEach(b => b.addEventListener('click', () => MFC.setShapeKind(b.dataset.shapeKind)));
  document.getElementById('shape-mode-rect').addEventListener('click', () => MFC.setShapeAspectMode('rect'));
  document.getElementById('inset-mode-square').addEventListener('click', () => MFC.setInsetAspectMode('square'));
  document.getElementById('inset-mode-rect').addEventListener('click', () => MFC.setInsetAspectMode('rect'));
  document.getElementById('inset-create').addEventListener('click', () => {
    const active = MFC.getCanvas().getActiveObject();
    if (active) MFC.createInsetFromContour(active);
  });
  MFC.loadInsetSizePreferences();
  ['inset-fixed-size', 'inset-fixed-w', 'inset-fixed-h', 'inset-magnification'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => MFC.saveInsetSizePreferences());
  });
  document.getElementById('inset-apply-size').addEventListener('click', () => MFC.applyExactSizeToSelectedContour());
  ['inset-stroke-color', 'inset-stroke-width', 'inset-dash'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => MFC.applyInsetContourStyle(id));
    document.getElementById(id).addEventListener('change', () => MFC.applyInsetContourStyle(id));
  });
  document.getElementById('shape-mode-square').addEventListener('click', () => MFC.setShapeAspectMode('square'));
  ['shape-stroke-color', 'shape-stroke-width', 'shape-dash', 'shape-fill-enabled', 'shape-fill-color'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => MFC.applyShapeStyle(id));
    document.getElementById(id).addEventListener('change', () => MFC.applyShapeStyle(id));
  });
  document.getElementById('path-mode-straight').addEventListener('click', () => MFC.setPathDefaultMode('straight'));
  document.getElementById('path-mode-bezier').addEventListener('click', () => MFC.setPathDefaultMode('bezier'));
  ['path-stroke-color','path-stroke-width','path-opacity','path-dash','path-line-cap','path-line-join','path-arrow-start','path-arrow-end'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => MFC.applyPathStyle(id));
    document.getElementById(id).addEventListener('change', () => MFC.applyPathStyle(id));
  });
  document.getElementById('path-edit-nodes').addEventListener('click', () => {
    const active=MFC.getCanvas().getActiveObject();
    if(active?.__mfcNodeEdit)MFC.exitPathEdit(active);else MFC.enterPathEdit(active);
  });
  document.getElementById('path-edit-done').addEventListener('click', () => MFC.exitPathEdit());
  document.getElementById('path-close-toggle').addEventListener('click', () => MFC.togglePathClosed());
  document.getElementById('path-node-corner').addEventListener('click', () => MFC.setSelectedNodeType('corner'));
  document.getElementById('path-node-smooth').addEventListener('click', () => MFC.setSelectedNodeType('smooth'));
  document.getElementById('path-node-delete').addEventListener('click', () => MFC.deleteSelectedPathNode());
  document.getElementById('path-segment-line').addEventListener('click', () => MFC.setSelectedIncomingSegment(false));
  document.getElementById('path-segment-curve').addEventListener('click', () => MFC.setSelectedIncomingSegment(true));
  document.getElementById('crop-apply').addEventListener('click', () => {
    MFC.applyCrop();
    MFC.setTool('select');
  });
  document.getElementById('crop-cancel').addEventListener('click', () => MFC.setTool('select'));

  // ---- object size panel ----
  document.getElementById('obj-width').addEventListener('change', () => MFC.applyObjectSizeFromFields('width'));
  document.getElementById('obj-height').addEventListener('change', () => MFC.applyObjectSizeFromFields('height'));
  document.getElementById('obj-x').addEventListener('change', () => MFC.applyObjectPositionFromFields());
  document.getElementById('obj-y').addEventListener('change', () => MFC.applyObjectPositionFromFields());
  document.querySelectorAll('#selection-bar input[type=number]').forEach(input => {
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
  });
  document.getElementById('obj-position-lock').addEventListener('click', () => MFC.togglePositionLockSelection());
  document.getElementById('obj-angle').addEventListener('change', (e) => MFC.setObjectAngle(parseFloat(e.target.value) || 0));
  document.getElementById('obj-rotate-ccw').addEventListener('click', () => MFC.rotateSelected(-90));
  document.getElementById('obj-rotate-cw').addEventListener('click', () => MFC.rotateSelected(90));
  document.getElementById('obj-adjust-crop').addEventListener('click', () => { MFC.setTool('select'); MFC.setTool('crop'); }); // PI-T7: the Crop tool adjusts a cropped panel
  document.getElementById('obj-uncrop').addEventListener('click', () => {
    const active = MFC.getCanvas().getActiveObject();
    if (active) MFC.uncropImage(active);
  });

  // ---- scale bar panel ----
  document.getElementById('sb-place-corner').addEventListener('click', () => {
    const corner = document.getElementById('sb-corner').value;
    const margin = parseFloat(document.getElementById('sb-margin').value) || 5;
    MFC.placeScaleBarAtCorner(corner, margin);
  });
  document.getElementById('sb-place-corner-multi').addEventListener('click', () => {
    const corner = document.getElementById('sb-corner').value;
    const margin = parseFloat(document.getElementById('sb-margin').value) || 5;
    MFC.placeScaleBarOnSelectedImages(corner, margin);
  });
  // Two sections (P5-T9): the next bar's fields (sb-*) update its preview; the selected bars' fields (sbs-*) edit them when committed.
  const sbFields = [['length','length'],['thickness','thickness'],['color','color'],['showlabel','label'],['label-size','labelSize'],['label-gap','labelGap'],['corner','corner'],['margin','margin']];
  sbFields.forEach(([name, field]) => {
    document.getElementById('sb-' + name).addEventListener('input', () => MFC.onScaleBarFieldChanged(field, false));
    document.getElementById('sb-' + name).addEventListener('change', () => MFC.onScaleBarFieldChanged(field, true));
    document.getElementById('sbs-' + name).addEventListener('change', () => MFC.onScaleBarFieldChanged(field, true, 'selected'));
  });
  document.getElementById('sb-ref-image').addEventListener('change', () => MFC.onScaleBarFieldChanged('ref', false));

  // ---- channel panel: calibration / alpha / tone (brightness+contrast) ----
  document.getElementById('ch-pixelsize').addEventListener('change', (e) => MFC.applyPixelSize(e.target.value));
  document.getElementById('ch-pixelsize').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  document.getElementById('ch-alpha-toggle').addEventListener('change', (e) => MFC.applyAlphaToggle(e.target.checked));

  // ---- channel panel: Z stack / time series plane ----
  document.getElementById('ch-zmode').addEventListener('change', (e) => MFC.applyStackPlane({ zMode: e.target.value }, true));
  [['ch-zslice', 'zIndex'], ['ch-tframe', 'tIndex']].forEach(([id, key]) => {
    const slider = document.getElementById(id), input = document.getElementById(id + '-val');
    slider.addEventListener('input', () => MFC.applyStackPlane({ [key]: parseInt(slider.value, 10) - 1 }, false));
    slider.addEventListener('change', () => MFC.applyStackPlane({ [key]: parseInt(slider.value, 10) - 1 }, true));
    input.addEventListener('change', () => MFC.applyStackPlane({ [key]: parseInt(input.value, 10) - 1 }, true));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
  });

  function readToneValues() {
    return {
      brightness: parseFloat(document.getElementById('ch-brightness-val').value),
      contrast: parseFloat(document.getElementById('ch-contrast-val').value)
    };
  }
  document.getElementById('ch-brightness').addEventListener('input', (e) => {
    MFC.applyBrightnessContrast(parseFloat(e.target.value), readToneValues().contrast);
  });
  document.getElementById('ch-contrast').addEventListener('input', (e) => {
    MFC.applyBrightnessContrast(readToneValues().brightness, parseFloat(e.target.value));
  });
  document.getElementById('ch-brightness-val').addEventListener('change', (e) => {
    MFC.applyBrightnessContrast(parseFloat(e.target.value), readToneValues().contrast);
    MFC.commitBrightnessContrast();
  });
  document.getElementById('ch-contrast-val').addEventListener('change', (e) => {
    MFC.applyBrightnessContrast(readToneValues().brightness, parseFloat(e.target.value));
    MFC.commitBrightnessContrast();
  });
  ['ch-brightness', 'ch-contrast'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => MFC.commitBrightnessContrast());
  });
  ['ch-brightness-val', 'ch-contrast-val'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  });
  document.getElementById('ch-tone-reset').addEventListener('click', () => MFC.resetToneCurve());

  // ---- text panel ----
  document.getElementById('text-font').addEventListener('change', async (e) => {
    await document.fonts.load('24px "' + e.target.value + '"');
    MFC.applyTextStyle('fontFamily', e.target.value);
  });
  document.getElementById('text-size').addEventListener('change', (e) => MFC.applyTextStyle('fontSize', parseFloat(e.target.value)));
  document.getElementById('text-color').addEventListener('input', (e) => MFC.applyTextStyle('fill', e.target.value));
  document.getElementById('text-bg-enabled').addEventListener('change', (e) => {
    MFC.applyTextStyle('backgroundColor', e.target.checked ? document.getElementById('text-bg-color').value : '');
  });
  document.getElementById('text-bg-color').addEventListener('input', (e) => {
    if (document.getElementById('text-bg-enabled').checked) MFC.applyTextStyle('backgroundColor', e.target.value);
  });
  document.getElementById('text-border-enabled').addEventListener('change', (e) => {
    MFC.applyTextBorder('mfcBorderWidth', e.target.checked ? (parseFloat(document.getElementById('text-border-width').value) || 2) : 0);
  });
  document.getElementById('text-border-width').addEventListener('input', (e) => {
    if (document.getElementById('text-border-enabled').checked) MFC.applyTextBorder('mfcBorderWidth', parseFloat(e.target.value) || 0);
  });
  document.getElementById('text-border-color').addEventListener('input', (e) => MFC.applyTextBorder('mfcBorderColor', e.target.value));
  document.getElementById('text-bold').addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('active'); // the button, also when its letter is clicked (B-T2)
    MFC.applyTextStyle('fontWeight', e.currentTarget.classList.contains('active') ? 'bold' : 'normal');
  });
  document.getElementById('text-italic').addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('active'); // the button, also when its letter is clicked (B-T2)
    MFC.applyTextStyle('fontStyle', e.currentTarget.classList.contains('active') ? 'italic' : 'normal');
  });
  document.getElementById('text-underline').addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('active');
    MFC.applyTextStyle('underline', e.currentTarget.classList.contains('active'));
  });
  ['left', 'center', 'right'].forEach(a => {
    document.getElementById('text-align-' + a).addEventListener('click', () => MFC.applyTextAlign(a));
  });
  ['top', 'middle', 'bottom'].forEach(a => {
    document.getElementById('text-valign-' + a).addEventListener('click', () => MFC.applyTextVerticalAlign(a));
  });
  document.getElementById('text-center-both').addEventListener('click', () => MFC.centerTextInBox());

  // ---- grid layout panel ----
  document.getElementById('btn-grid').addEventListener('click', () => {
    document.getElementById('panel-grid').classList.remove('hidden');
    MFC_UI.focusPanel('panel-grid', true);
  });
  // Its fields and buttons: js/layout/grid-panel.js.

  // ---- zoom (canvas, not page) ----
  document.getElementById('zoom-in').addEventListener('click', () => MFC.zoomIn());
  document.getElementById('zoom-out').addEventListener('click', () => MFC.zoomOut());
  document.getElementById('zoom-reset').addEventListener('click', () => MFC.zoomReset());
  document.getElementById('zoom-selection').addEventListener('click', () => MFC.zoomToSelection());
  MFC.updateZoomDisplay();

  // ---- alignment bar ----
  document.querySelectorAll('#selection-bar button[data-align]').forEach(b => {
    b.addEventListener('click', () => MFC.align(b.dataset.align));
  });
  document.getElementById('btn-group').addEventListener('click', () => MFC.groupSelection());
  document.getElementById('btn-crop-shape').addEventListener('click', () => MFC.cropToShape());
  document.getElementById('obj-release-clip').addEventListener('click', () => MFC.releaseShapeCrop());
  document.getElementById('btn-ungroup').addEventListener('click', () => MFC.ungroupSelection());
  document.getElementById('layers-show-all').addEventListener('click', () => MFC.setAllLayersVisible(true));
  document.getElementById('layers-hide-all').addEventListener('click', () => MFC.setAllLayersVisible(false));

  // ---- keyboard shortcuts: js/ui/keyboard.js, from the action registry (P4-T2) ----

  // ---- color palette swatches (quick-pick row under every color input) ----
  attachColorPalettesToAllInputs();
});

function attachColorPalettesToAllInputs() {
  const NORMAL = ['#e6194b', '#f58231', '#ffe119', '#3cb44b', '#46f0f0', '#4363d8', '#911eb4', '#f032e6', '#000000', '#ffffff'];
  const PASTEL = ['#ffb3ba', '#ffdfba', '#ffffba', '#baffc9', '#bae1ff', '#d5baff', '#e8d5c4', '#d0d0d0'];
  const DARK = ['#8f3049', '#8f5329', '#72621f', '#315f4c', '#275b69', '#3f4e87', '#604a78', '#493d45'];
  const GRAYS = ['#f4f4f4', '#d0d0d0', '#a0a0a0', '#707070', '#484848', '#242424'];
  // Pure ImageJ channel colors first, so fluorescence annotations can match LUTs exactly.
  const IMAGEJ = [['#FF0000', 'Red'], ['#00FF00', 'Green'], ['#0000FF', 'Blue'], ['#FF00FF', 'Magenta'], ['#00FFFF', 'Cyan'], ['#FFFF00', 'Yellow']];
  const PALETTE = [...IMAGEJ, null, ...NORMAL, ...PASTEL, ...DARK, ...GRAYS];

  ['text-color', 'text-bg-color', 'text-border-color', 'shape-stroke-color', 'shape-fill-color', 'path-stroke-color', 'sb-color', 'sbs-color', 'inset-stroke-color', 'side-label-border-color', 'letters-color', 'ch-ortho-color', 'ch-ortho-gap-color'].forEach(id => {
    const input = document.getElementById(id);
    if (input) attachColorPalette(input, PALETTE);
  });
}

function attachColorPalette(input, colors) {
  const row = document.createElement('div');
  row.className = 'color-palette';
  colors.forEach(entry => {
    if (entry === null) { const br = document.createElement('span'); br.className = 'palette-break'; row.appendChild(br); return; }
    const [c, name] = Array.isArray(entry) ? entry : [entry, ''];
    const b = document.createElement('button');
    b.type = 'button';
    b.style.background = c;
    b.title = name ? `${name} ${c} (ImageJ)` : c;
    if (name) b.dataset.imagej = name.toLowerCase();
    b.addEventListener('click', () => {
      input.value = c.toLowerCase();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    row.appendChild(b);
  });
  const anchor = input.closest('label') || input;
  anchor.insertAdjacentElement('afterend', row);
}
