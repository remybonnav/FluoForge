/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The Panel label tool (key L; P6-T4, formerly the Channel legend tool): choosing it opens the Panel label
   panel, where "Add labels" adds channel labels, a condition label or both to the selected panels
   (js/tools/side-labels.js). This module shows the panel while the tool is active, and gives the colours and
   names that channel labels, quick-figure headers and channel auto-labels write.
   P6-T4 took away the panel's other kind of label, one text box listing all of an image's channels: such
   boxes in figures made before are ordinary text boxes (mfcType "text", no link), which open and are
   edited with the Text panel as before. */

import { currentTool, registry } from '../core/state.js';
import { calibrationColours } from '../image/composite-core.js';
import { legendName } from './channel-name.js';
import { refreshSideLabelControls } from './side-labels.js';

export const LEGEND_BACKGROUNDS = { black: '#000000', white: '#ffffff', transparent: '' };
const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
function luminance(color) {
  const v = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const contrast = (a, b) => { const [h, l] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (h + 0.05) / (l + 0.05); };
/** The text colour that reads on a background: white on black, black on white or transparent. */
const plainColor = background => (background === 'black' ? '#ffffff' : '#000000');

/** A channel's colour in the legend: its colour table at the channel's max (pure green for a green
    channel, yellow for viridis). On a black or white background, a colour that would not show
    (contrast below 1.2: grey or yellow on white, black on black) becomes black or white; green,
    cyan and blue keep their colour. */
export function legendColor(ch, background = 'black') {
  const c = calibrationColours(ch), color = hex([c[765], c[766], c[767]]);
  const bg = LEGEND_BACKGROUNDS[background];
  return bg && contrast(color, bg) < 1.2 ? plainColor(background) : color;
}

/** A channel's colour in a header on the page (quick figure, P5-T2): its own colour, as the legend gives it on its
    default background, so yellow stays yellow. Only a colour that would vanish on the white page (contrast below
    1.05: white or nearly, such as Grays at its max) is written in black. */
export function headerColor(ch) {
  const c = calibrationColours(ch), color = hex([c[765], c[766], c[767]]);
  return contrast(color, LEGEND_BACKGROUNDS.white) < 1.05 ? '#000000' : color;
}

/** The shown channels of an image as [{ name, color }], in channel order. Names are legend names (P5-T3: "Ch1-DAPI",
    10 characters at most, js/tools/channel-name.js); with `full`, the whole name, as before P5-T3 (labels made
    before it keep their names when they are filled again). */
export function legendEntries(img, background = 'black', { full = false } = {}) {
  const raw = registry[img.mfcId]?.rawImage;
  if (!raw) return [];
  return raw.channels.map((ch, i) => ({ ch, i })).filter(({ ch }) => ch.enabled)
    .map(({ ch, i }) => ({ name: full ? String(ch.name || `Ch ${i + 1}`).trim() || `Ch ${i + 1}` : legendName(ch.name, i), color: legendColor(ch, background) }));
}

/** Shows the Panel label panel while the tool is active, with the options of the next labels. */
export function refreshPanel() {
  const panel = document.getElementById('panel-legend');
  if (!panel) return;
  panel.classList.toggle('hidden', currentTool !== 'legend');
  refreshSideLabelControls();
}

/** Choosing the tool only opens its panel (PI-T17): labels are added by "Add labels". */
export function activate() {
  refreshPanel();
}
export function deactivate() {}
