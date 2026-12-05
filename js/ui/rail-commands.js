/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The figure commands of the tool rail (P5-T6): Grid, Quick figure and Series montage, also in the menus
   (Arrange ▸ Grid…, Image ▸ Quick figure…, Image ▸ Series montage…). Each button names its command
   (data-action) and runs it through the action registry (js/core/actions.js, js/ui/commands.js), so it does
   exactly what its menu item does: the same dialog, the same arrangement. They are commands, not tools: they do
   not change the active tool and are never pressed. Like their menu items they need an open figure; disabled,
   their title says why. The rail's arrow keys reach them (js/ui/a11y.js); focused from the keyboard, each shows
   its title as the tool buttons do. */

import { actionAvailable, actionById, runAction, shortcutText, titleOf } from '../core/actions.js';
import { canvas } from '../core/state.js';

const NO_FIGURE = 'Open or create a figure first.';

function context() {
  const active = canvas ? canvas.getActiveObject() : null;
  return { active, objects: !active ? [] : active.type === 'activeSelection' ? active.getObjects() : [active] };
}

/** The button's title: its command's, with its shortcut; when it is disabled, why. */
function describe(button) {
  const action = actionById(button.dataset.action);
  if (!action) return;
  const keys = shortcutText(action), title = titleOf(action, context()) || button.getAttribute('aria-label');
  const full = keys && !title.includes(`(${keys})`) ? `${title} (${keys})` : title;
  button.title = button.disabled ? `${full}. ${NO_FIGURE}` : full;
  const tip = button.querySelector('.tool-tip');
  if (tip) tip.textContent = button.title;
}

export const railCommands = () => [...document.querySelectorAll('#tool-rail .rail-cmd[data-action]')];

export function installRailCommands() {
  for (const button of railCommands()) {
    if (button.dataset.railReady) continue;
    button.dataset.railReady = '1';
    const tip = document.createElement('span');
    tip.className = 'tool-tip'; tip.setAttribute('aria-hidden', 'true');
    button.append(tip);
    button.addEventListener('click', () => {
      const action = actionById(button.dataset.action), ctx = context();
      if (action && actionAvailable(action, ctx)) runAction(action, ctx);
    });
    // Enabled and disabled with the figure (data-requires-document, js/main.js): the title follows.
    new MutationObserver(() => describe(button)).observe(button, { attributes: true, attributeFilter: ['disabled'] });
    describe(button);
  }
}
