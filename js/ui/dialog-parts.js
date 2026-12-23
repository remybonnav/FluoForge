/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* What the dialogs of templates (js/ui/templates.js) and workspaces (js/ui/workspaces.js) share: elements,
   buttons, the bottom kept in sight, a question asked in place, the dialog's keys, and saving a text as a file. */

export const el = (tag, className, text) => { const e = document.createElement(tag); if (className) e.className = className; if (text != null) e.textContent = text; return e; };
export const button = (id, text, title, className) => { const b = el('button', className, text); b.type = 'button'; if (id) b.id = id; b.title = title; return b; };

/** The bottom of a dialog, in sight while the rest scrolls. */
export const footer = (...parts) => { const f = el('div', 'template-footer'); f.append(...parts); return f; };

/**
 * Asks a question in place, in `box` (hidden while empty): the text, an input when `value` is given, then
 * Cancel and the button `yes`. Esc and Cancel take the question away and call onCancel; onYes(value) runs
 * the answer, and a failure is shown with the question.
 */
export function askInPlace(box, { text, yes, yesTitle, value, onYes, onCancel }) {
  const asking = value != null;
  const row = el('div', 'template-ask'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', text);
  const problem = el('p', 'export-error'); problem.setAttribute('role', 'alert');
  const no = button(null, 'Cancel', 'Change nothing (Esc)', 'template-ask-cancel'), ok = button(null, yes, yesTitle, 'template-ask-yes');
  let input = null;
  if (asking) {
    input = el('input'); input.type = 'text'; input.value = value; input.maxLength = 120; input.title = text;
    const label = el('label', 'export-field'); label.append(el('span', null, text), input); row.append(label);
  } else row.append(el('p', null, text));
  const buttons = el('div', 'btn-row'); buttons.append(no, ok); row.append(buttons, problem);
  const close = () => { box.replaceChildren(); box.hidden = true; };
  const cancel = () => { close(); onCancel(); };
  const answer = async () => {
    if (ok.disabled) return;
    ok.disabled = true; problem.textContent = '';
    try { await onYes(input ? input.value : undefined, close); }
    catch (e) { ok.disabled = false; problem.textContent = e.message; if (input) input.focus(); else no.focus(); }
  };
  no.addEventListener('click', cancel); ok.addEventListener('click', answer);
  row.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
    else if (e.key === 'Enter' && e.target === input) { e.preventDefault(); answer(); }
  });
  box.hidden = false; box.replaceChildren(row);
  if (input) { input.focus(); input.select(); } else no.focus();
}

/** Keeps Tab inside a dialog and closes it on Esc. */
export function trapKeys(backdrop, dialog, done) {
  backdrop.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); done(); return; }
    if (e.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('input:checked, input[type=text], button')].filter(c => !c.disabled && c.offsetParent !== null), first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}

/**
 * Saves a text as a file, <name><extension>: where the user chooses, with the system Save dialog, or as a
 * download in a browser without one. `pickerExtension` is the ending given to that dialog (Chrome refuses one
 * longer than 16 characters). Resolves to { filename, chosen }, or null when the Save dialog was cancelled.
 */
export async function saveTextFile({ name, text, extension, description, fallback, pickerExtension = extension }) {
  const filename = (String(name).replace(/[\\/:*?"<>|]+/g, '_').trim() || fallback) + extension;
  const blob = new Blob([text], { type: 'application/json' });
  if (!window.showSaveFilePicker) { MFC_EXPORT.download(blob, filename); return { filename, chosen: false }; }
  let handle;
  try { handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description, accept: { 'application/json': [pickerExtension] } }] }); }
  catch (error) { if (error.name === 'AbortError') return null; throw error; }
  const writable = await handle.createWritable();
  try { await writable.write(blob); await writable.close(); }
  catch (error) { await writable.abort().catch(() => {}); throw error; }
  return { filename: handle.name || filename, chosen: true };
}
/** Where a saved file went, for a message. */
export const whereSaved = ({ filename, chosen }) => `as a file on disk: ${filename}, ${chosen ? 'in the folder you chose' : 'in your browser\'s Downloads folder'}.`;
