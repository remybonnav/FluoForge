/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Colour-vision and grey-scale preview: the eye button in the menu bar (next to zoom and pages), View ▸
   Colour-vision preview, and Shift+V for the next one (P4-T1). View only: an SVG colour-matrix filter
   (index.html, #vision-filters) on the canvas container. Nothing in the figure, the history, the
   project or the exports changes (exports recomposite from the source data), and the choice is not
   remembered: every session starts in normal colours. A badge over the canvas says a preview is on,
   and the button shows its short name. */

export const VISION_MODES = {
  normal: { label: 'Normal', short: 'Normal', filter: null },
  deuteranopia: { label: 'Deuteranopia (no green cones)', short: 'Deutan', filter: 'vision-deuteranopia' },
  protanopia: { label: 'Protanopia (no red cones)', short: 'Protan', filter: 'vision-protanopia' },
  tritanopia: { label: 'Tritanopia (no blue cones)', short: 'Tritan', filter: 'vision-tritanopia' },
  greyscale: { label: 'Grey-scale', short: 'Grey', filter: 'vision-greyscale' }
};

let current = 'normal';
export const visionPreview = () => current;

/** Shows the canvas as seen with the given mode ('normal' turns the preview off). */
export function setVisionPreview(mode) {
  if (!VISION_MODES[mode]) mode = 'normal';
  current = mode;
  const { label, short, filter } = VISION_MODES[mode];
  document.getElementById('canvas-scroll').style.filter = filter ? `url(#${filter})` : '';
  document.querySelectorAll('[data-vision-value]').forEach(item => item.setAttribute('aria-checked', String(item.dataset.visionValue === mode)));
  const button = document.getElementById('vision-btn');
  button.classList.toggle('vision-on', !!filter);
  document.getElementById('vision-btn-label').textContent = short;
  button.setAttribute('aria-label', 'Colour-vision preview: ' + (filter ? label : 'off'));
  const badge = document.getElementById('vision-badge');
  badge.hidden = !filter;
  document.getElementById('vision-badge-text').textContent = filter ? `Preview: ${label}. View only, not exported.` : '';
  return mode;
}

/** Shift+V: the next preview, back to Normal after Grey-scale. */
export function cycleVisionPreview() {
  const modes = Object.keys(VISION_MODES);
  return setVisionPreview(modes[(modes.indexOf(current) + 1) % modes.length]);
}

document.querySelectorAll('[data-vision-value]').forEach(item => item.addEventListener('click', () => setVisionPreview(item.dataset.visionValue)));
document.getElementById('vision-normal').addEventListener('click', () => {
  setVisionPreview('normal');
  const button = document.getElementById('vision-btn');
  button.focus();
  // Firefox can ignore a focus() made while the clicked button is being hidden; try again next frame.
  if (document.activeElement !== button) requestAnimationFrame(() => button.focus());
});
