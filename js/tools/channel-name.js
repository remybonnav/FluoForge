/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* A channel's name as written in a legend, a side label or a channel auto-label (P5-T3): long names made long
   legends that did not fit their panel. Each channel is written "Ch" + its number + "-" + its name ("Ch2-DAPI"),
   at most LEGEND_NAME_MAX characters in all ("Ch1-" included); a longer one is cut so that its last character
   is "." ("Ch1-Membr."). A channel without a name, or named only by its own number ("Ch 1", the name a file
   without channel names gets), is "Ch1", "Ch2"… The number is the channel's place in the file
   (from 1). Characters are counted as characters, not UTF-16 code units (µ, Greek letters and other symbols
   count as one), after the spaces at both ends of the name are trimmed. The full name stays everywhere else
   (Channels panel, Image info, figure report, tooltips). Quick figure headers keep their own rule
   (js/image/montage.js). Pure: no DOM. */

export const LEGEND_NAME_MAX = 10;

/** The legend name of channel `index` (from 0) named `name`: "Ch<n>-<name>", at most LEGEND_NAME_MAX characters. */
export function legendName(name, index = 0) {
  const number = `Ch${index + 1}`, trimmed = String(name ?? '').trim();
  // No name, or only its own number (a file without names gives "Ch 1", "Ch 2"…): "Ch1", not "Ch1-Ch 1".
  if (!trimmed || trimmed.replace(/\s+/g, '').toLowerCase() === number.toLowerCase()) return number;
  const chars = Array.from(`${number}-${trimmed}`);
  return chars.length > LEGEND_NAME_MAX ? chars.slice(0, LEGEND_NAME_MAX - 1).join('') + '.' : chars.join('');
}
