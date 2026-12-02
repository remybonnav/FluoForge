/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Icons from the sprite in index.html (#icon-sprite, P4-T1): <svg class="icon"><use href="#i-…"/></svg>.
   Drawn with the current text colour, hidden from screen readers (the control around it has the name). */

const SVG = 'http://www.w3.org/2000/svg';

/** An icon element for the sprite symbol `name` (for example 'i-warning'). */
export function icon(name, cls = 'icon') {
  const svg = document.createElementNS(SVG, 'svg'), use = document.createElementNS(SVG, 'use');
  svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}
