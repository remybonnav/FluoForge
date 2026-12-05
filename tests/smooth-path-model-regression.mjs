// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* P5-T10: smoothing a drawn line (js/tools/smooth-path.js), in Node. A zigzag of many points becomes far fewer
   curves, every drawn point within the tolerance of the curve; a tolerance of 0 keeps every point; a closed line
   loops; the tolerance is in the points' units, so a zoomed drawing given tolerance ÷ zoom gives the same shape.
   Run alone: node tests/smooth-path-model-regression.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export async function runSmoothPathModelRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const M = await import(pathToFileURL(join(ROOT, 'js/tools/smooth-path.js')).href);
  let seed = 7; const jitter = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - 0.5);
  // A hand-drawn zigzag: 10 teeth, 500 points 2 px apart, with a little tremor.
  const zigzag = Array.from({ length: 500 }, (_, i) => { const ph = (i % 50) / 50; return { x: i * 2, y: (ph < 0.5 ? ph : 1 - ph) * 200 + jitter() * 1.5 }; });
  // An independent distance check: each segment sampled 200 times (not the module's own sampling).
  const farthest = (points, nodes, closed = false) => {
    const line = [];
    const count = closed ? nodes.length : nodes.length - 1;
    for (let j = 0; j < count; j++) for (let s = 0; s <= 200; s++) line.push(M.segmentAt(nodes[j], nodes[(j + 1) % nodes.length], s / 200));
    return Math.max(...points.map(p => Math.min(...line.slice(1).map((q, i) => M.segmentDistance(p, line[i], q)))));
  };

  // ---- far fewer curves, within the tolerance ----
  for (const tol of [1, 2, 4]) {
    const { nodes } = M.smoothPoints(zigzag, tol);
    const curves = nodes.length - 1, far = farthest(zigzag, nodes);
    assert(`Tolerance ${tol} px: 500 drawn points become far fewer curves (at most a sixth)`, curves <= 500 / 6, curves);
    assert(`…and every drawn point is within ${tol} px of the curve`, far <= tol + 1e-6, far.toFixed(3));
  }
  const smooth4 = M.smoothPoints(zigzag, 4).nodes;
  assert('The curves are cubic Béziers between smooth points (handles on both sides, aligned)', smooth4.slice(1, -1).every(n => n.type === 'smooth' && n.handleIn && n.handleOut &&
    Math.abs((n.handleOut.x - n.x) * (n.y - n.handleIn.y) - (n.handleOut.y - n.y) * (n.x - n.handleIn.x)) < 1e-6));
  assert('…from the first drawn point to the last', smooth4[0].x === zigzag[0].x && smooth4[0].y === zigzag[0].y && smooth4.at(-1).x === zigzag.at(-1).x && !smooth4[0].handleIn && !smooth4.at(-1).handleOut);
  assert('A larger tolerance keeps fewer points', M.smoothPoints(zigzag, 8).nodes.length < M.smoothPoints(zigzag, 1).nodes.length);

  // ---- 0 keeps every point ----
  const raw = M.smoothPoints(zigzag, 0);
  assert('Smoothing 0 keeps every drawn point, in order, joined by straight lines', raw.nodes.length === 500 &&
    raw.nodes.every((n, i) => n.x === zigzag[i].x && n.y === zigzag[i].y && n.type === 'corner' && !n.handleIn && !n.handleOut));
  assert('…only repeated points (the pointer still) are left out', M.smoothPoints([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 1 }, { x: 5, y: 1 }, { x: 9, y: 3 }], 0).nodes.length === 3);

  // ---- a straight stroke stays two points; a tiny one stays as it is ----
  const straight = Array.from({ length: 100 }, (_, i) => ({ x: i, y: 2 * i + jitter() * 0.4 }));
  const s2 = M.smoothPoints(straight, 1).nodes;
  assert('A straight stroke becomes one straight segment', s2.length === 2 && s2.every(n => n.type === 'corner'));

  // ---- closed ----
  const circle = Array.from({ length: 360 }, (_, i) => ({ x: 100 + 80 * Math.cos(i / 360 * 2 * Math.PI) + jitter(), y: 100 + 80 * Math.sin(i / 360 * 2 * Math.PI) + jitter() }));
  const loop = M.smoothPoints(circle, 2, { closed: true });
  assert('Closed: a drawn circle becomes a loop of a few smooth points', loop.closed && loop.nodes.length >= 3 && loop.nodes.length <= 30 && loop.nodes.every(n => n.handleIn && n.handleOut), loop.nodes.length);
  assert('…within the tolerance, the closing segment included', farthest(circle, loop.nodes, true) <= 2 + 1e-6);
  assert('A line too short to close (two points) stays open', !M.smoothPoints([{ x: 0, y: 0 }, { x: 10, y: 0 }], 1, { closed: true }).closed);

  // ---- the tolerance follows the zoom ----
  // The same stroke drawn at 200 % covers half the page distance; with tolerance ÷ 2 it keeps the same points.
  const half = zigzag.map(p => ({ x: p.x / 2, y: p.y / 2 }));
  const atZoom1 = M.smoothPoints(zigzag, 3).nodes, atZoom2 = M.smoothPoints(half, 3 / 2).nodes;
  assert('Tolerance in screen pixels: the same stroke at 200 % (tolerance ÷ 2) keeps the same points', atZoom1.length === atZoom2.length &&
    atZoom1.every((n, i) => Math.abs(n.x / 2 - atZoom2[i].x) < 1e-9 && Math.abs(n.y / 2 - atZoom2[i].y) < 1e-9));

  // ---- fast enough for a long stroke ----
  const long = Array.from({ length: 5000 }, (_, i) => ({ x: i * 0.3, y: Math.sin(i / 40) * 60 + jitter() * 2 }));
  const started = performance.now(), longNodes = M.smoothPoints(long, 2).nodes, ms = performance.now() - started;
  assert('5000 points are smoothed in well under a second', ms < 1000 && longNodes.length < 500, `${ms.toFixed(0)} ms, ${longNodes.length} points`);
  return checks;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checks = await runSmoothPathModelRegressions();
  console.log(`smooth-path-model-regression: ${checks.length} checks passed`);
}
