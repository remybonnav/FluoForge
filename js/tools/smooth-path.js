/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Smoothing a drawn line into a few curves (P5-T10), without Fabric, so it is tested in Node.
   The drawn points are simplified (Ramer–Douglas–Peucker: a point is kept when the line without it would pass
   farther than the tolerance from it), then joined by cubic Bézier curves whose tangents follow the neighbouring
   points (Catmull-Rom, scaled by the length of each side, so short and long sides do not overshoot). Rounding a
   corner can take the curve farther than the tolerance from a drawn point; the farthest such point is then kept
   too, until every drawn point is within the tolerance of the curve. A tolerance of 0 keeps every point, joined
   by straight lines. The nodes are those of the Pen tool (js/tools/path.js): { x, y, type, handleIn, handleOut }. */

const pt = (x, y) => ({ x, y });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The distance from p to the segment ab. */
export function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  if (!len2) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The points without repeats (a point at the same place as the one before). */
export function distinctPoints(points) {
  const out = [];
  for (const p of points) if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && (!out.length || dist(out[out.length - 1], p) > 1e-9)) out.push(pt(p.x, p.y));
  return out;
}

/** Ramer–Douglas–Peucker: the indices of the points kept, first and last included, in order. */
export function simplifyIndices(points, tolerance) {
  const n = points.length;
  if (n <= 2 || !(tolerance > 0)) return points.map((_, i) => i);
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1, far = tolerance;
    for (let i = a + 1; i < b; i++) { const d = segmentDistance(points[i], points[a], points[b]); if (d > far) { far = d; worst = i; } }
    if (worst > 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  const out = []; keep.forEach((k, i) => { if (k) out.push(i); });
  return out;
}

/** Smooth nodes through the anchors (Catmull-Rom tangents scaled by each side's length). Two anchors of an open
    line make a straight segment. */
export function smoothNodesThrough(anchors, closed = false) {
  const m = anchors.length;
  const nodes = anchors.map(a => ({ x: a.x, y: a.y, type: 'smooth', handleIn: null, handleOut: null }));
  if (m < 2 || (!closed && m === 2)) { nodes.forEach(n => { n.type = 'corner'; }); return nodes; }
  for (let j = 0; j < m; j++) {
    const prev = j > 0 ? anchors[j - 1] : (closed ? anchors[m - 1] : null);
    const next = j < m - 1 ? anchors[j + 1] : (closed ? anchors[0] : null);
    const a = anchors[j];
    if (prev && next) {
      const dp = dist(prev, a), dn = dist(a, next), sum = dp + dn || 1;
      const tx = (next.x - prev.x) / sum, ty = (next.y - prev.y) / sum;
      nodes[j].handleIn = pt(a.x - tx * dp / 3, a.y - ty * dp / 3);
      nodes[j].handleOut = pt(a.x + tx * dn / 3, a.y + ty * dn / 3);
    } else if (next) { // the start of an open line: towards the next anchor
      nodes[j].handleOut = pt(a.x + (next.x - a.x) / 3, a.y + (next.y - a.y) / 3);
    } else { // its end
      nodes[j].handleIn = pt(a.x - (a.x - prev.x) / 3, a.y - (a.y - prev.y) / 3);
    }
  }
  return nodes;
}

/** A point of the segment from node a to node b, at t (0…1): a cubic Bézier, or a straight line without handles. */
export function segmentAt(a, b, t) {
  const p1 = a.handleOut || a, p2 = b.handleIn || b, u = 1 - t;
  return pt(u * u * u * a.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * b.x,
    u * u * u * a.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * b.y);
}

/** The segment from a to b as a polyline of `steps` pieces. */
export function sampleSegment(a, b, steps = 32) {
  const out = []; for (let s = 0; s <= steps; s++) out.push(segmentAt(a, b, s / steps)); return out;
}

/** The distance from p to a sampled curve (a polyline). */
function polylineDistance(p, line) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) best = Math.min(best, segmentDistance(p, line[i - 1], line[i]));
  return best;
}

/** The farthest any drawn point lies from the nodes' curve, segment by segment (the points between two kept ones
    belong to the segment between them). `kept` are the points' indices of the nodes. */
function worstPerSegment(points, kept, nodes, closed, tolerance) {
  const found = [];
  const segments = closed ? kept.length : kept.length - 1;
  for (let j = 0; j < segments; j++) {
    const from = kept[j], to = j + 1 < kept.length ? kept[j + 1] : points.length; // closed: back to the first point
    if (to - from < 2) continue;
    const line = sampleSegment(nodes[j], nodes[(j + 1) % nodes.length]);
    let worst = -1, far = tolerance;
    for (let i = from + 1; i < to; i++) { const d = polylineDistance(points[i], line); if (d > far) { far = d; worst = i; } }
    if (worst >= 0) found.push(worst);
  }
  return found;
}

/**
 * The Pen-tool nodes of a drawn line, smoothed within `tolerance` (in the points' own units).
 * @param {{x:number,y:number}[]} points the drawn points, in order
 * @param {number} tolerance how far the curve may pass from a drawn point; 0 keeps every point (straight segments)
 * @param {{closed?: boolean}} options closed: the end joins the start
 * @returns {{nodes: object[], closed: boolean}}
 */
export function smoothPoints(points, tolerance, { closed = false } = {}) {
  let pts = distinctPoints(points);
  if (closed && pts.length > 3 && dist(pts[0], pts[pts.length - 1]) <= Math.max(tolerance, 1e-9)) pts = pts.slice(0, -1); // the end on the start
  const isClosed = closed && pts.length >= 3;
  if (!(tolerance > 0) || pts.length < 3) return { nodes: pts.map(p => ({ x: p.x, y: p.y, type: 'corner', handleIn: null, handleOut: null })), closed: isClosed };
  // A closed line is simplified as the open line back to its start, whose last point (the start again) is dropped.
  let kept = simplifyIndices(isClosed ? [...pts, pts[0]] : pts, tolerance);
  if (isClosed) kept = kept.filter(i => i < pts.length);
  if (isClosed && kept.length < 3) { // a loop needs three anchors: the start and the two points farthest along it
    const third = Math.round(pts.length / 3);
    kept = [...new Set([0, third, 2 * third])].sort((a, b) => a - b);
  }
  let nodes = smoothNodesThrough(kept.map(i => pts[i]), isClosed);
  for (let pass = 0; pass < pts.length; pass++) {
    const add = worstPerSegment(pts, kept, nodes, isClosed, tolerance);
    if (!add.length) break;
    kept = [...new Set([...kept, ...add])].sort((a, b) => a - b);
    nodes = smoothNodesThrough(kept.map(i => pts[i]), isClosed);
  }
  return { nodes, closed: isClosed };
}

/** How far the farthest drawn point lies from the nodes' curve (sampled finely): for tests and checks. */
export function maxDistanceToCurve(points, nodes, closed = false, steps = 64) {
  const line = [];
  const segments = closed ? nodes.length : nodes.length - 1;
  if (nodes.length === 1) line.push(pt(nodes[0].x, nodes[0].y));
  for (let j = 0; j < segments; j++) { const s = sampleSegment(nodes[j], nodes[(j + 1) % nodes.length], steps); line.push(...(j ? s.slice(1) : s)); }
  if (line.length === 1) return Math.max(...points.map(p => dist(p, line[0])));
  return Math.max(...points.map(p => polylineDistance(p, line)));
}
