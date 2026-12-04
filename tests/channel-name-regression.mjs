// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T3: a channel's legend name (js/tools/channel-name.js), in Node: "Ch" + its number + "-" + its name, at most
   10 characters in all ("Ch1-" included), a longer one cut so that its last character is "."; no name gives
   "Ch1", and so does a name that is only its own number ("Ch 1"); spaces at both ends trimmed; characters counted as characters (µ, Greek letters, a symbol outside the
   basic plane count as one); channel 10 and above.
   Run alone: node tests/channel-name-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runChannelNameRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const N = await import(pathToFileURL(join(ROOT, 'js/tools/channel-name.js')).href);
  const n = (name, i = 0) => N.legendName(name, i);
  assert('The cap is 10 characters', N.LEGEND_NAME_MAX === 10);
  assert('A channel without a name (missing, empty or spaces) is "Ch" and its number',
    n(undefined, 0) === 'Ch1' && n(null, 1) === 'Ch2' && n('', 2) === 'Ch3' && n('   ', 3) === 'Ch4');
  assert('A name that is only the channel\'s own number (a file without names: "Ch 1") is "Ch1", not "Ch1-Ch 1"; another number is a name',
    n('Ch 1', 0) === 'Ch1' && n(' ch2 ', 1) === 'Ch2' && n('CH 10', 9) === 'Ch10' && n('Ch 1', 1) === 'Ch2-Ch 1', n('Ch 1', 1));
  assert('A short name is "Ch<n>-" and the name, whole', n('DAPI', 1) === 'Ch2-DAPI' && n('GFP', 0) === 'Ch1-GFP', n('DAPI', 1));
  assert('A name that makes exactly 10 characters is kept whole', n('Actin1', 0) === 'Ch1-Actin1' && Array.from(n('Actin1', 0)).length === 10);
  assert('…one that makes 11 is cut: 9 characters and "."', n('Actin12', 0) === 'Ch1-Actin.' && n('Membrane', 0) === 'Ch1-Membr.', n('Actin12', 0));
  assert('A long name (25 characters) gives 10 characters ending in "."',
    n('c1Membrane_c2Vessel_liver', 0) === 'Ch1-c1Mem.' && n('c:3/4 - 182gKO_MI3c3-17_Max #1', 2) === 'Ch3-c:3/4.', n('c1Membrane_c2Vessel_liver', 0));
  assert('Spaces at both ends of the name are trimmed first', n('  DAPI  ', 1) === 'Ch2-DAPI' && n('\tActin1 \n', 0) === 'Ch1-Actin1');
  assert('Channel 10 and above: the number takes its room within the 10 characters', n('DAPI', 9) === 'Ch10-DAPI' && n('Tubulin', 9) === 'Ch10-Tubu.' && n('', 11) === 'Ch12');
  assert('Characters are counted as characters: µ and Greek letters count as one',
    n('µm-αβγ', 0) === 'Ch1-µm-αβγ' && Array.from(n('µm-αβγδ', 0)).length === 10 && n('µm-αβγδε', 0) === 'Ch1-µm-αβ.', n('µm-αβγδε', 0));
  assert('…and a symbol outside the basic plane (two UTF-16 units) counts as one, never cut in half',
    n('𝛼𝛽𝛾𝛿𝜀𝜁𝜂', 0) === 'Ch1-𝛼𝛽𝛾𝛿𝜀.' && !/[\ud800-\udbff]\.$/.test(n('𝛼𝛽𝛾𝛿𝜀𝜁𝜂', 0)), n('𝛼𝛽𝛾𝛿𝜀𝜁𝜂', 0));
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runChannelNameRegressions().then(checks => { checks.forEach(c => console.log('PASS', c)); console.log(`${checks.length} checks passed`); })
    .catch(error => { console.error('FAIL', error.message); process.exit(1); });
}
