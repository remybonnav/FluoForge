/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Arrowheads of pen paths when the path is resized.
   Pen paths keep their line width on the page when resized (strokeUniform). Their arrowheads were
   drawn in the path's own units, so they shrank or grew with it: a smaller path got an arrowhead
   thinner than its line, which then seemed to grow out of the tip. Now:
   - the arrowhead is max(10, 4 × line width) long and 0.45 × that wide on the page at any size,
     with uneven stretching and inside a scaled group; its tip stays on the end node;
   - paths whose line scales with them keep arrowheads that scale too (unchanged);
   - the line stops inside the arrowhead, 3/4 of the head length before the tip measured along the path
     (at most half the path), for every cap: it no longer runs through the head, and a round or square cap
     no longer bulges out of the narrow tip, even with a node right next to the tip (v0.1.19);
   - the double-click that finishes a path no longer inserts a node 10 px before its end (that stub held
     the line's end under the arrowhead in v0.1.18);
   - the canvas, the SVG export (vector polygons) and resizing with the W field agree. */

async function runArrowheadRegressions() {
  const checks = [];
  const assert = (name, ok, detail) => { if (!ok) throw new Error(name + (detail != null ? ': ' + detail : '')); checks.push(name); };
  const P = await import(new URL('js/tools/path.js', document.baseURI).href);
  const Z = await import(new URL('js/core/zoom.js', document.baseURI).href);
  MFC.applyDocProps({ name: 'Arrowheads', width: 900, height: 600, unit: 'px', dpi: 300 });
  const canvas = MFC.getCanvas();
  canvas.getObjects().filter(o => o.mfcId).forEach(o => canvas.remove(o));
  MFC.setZoom(1); MFC.setTool('select');
  document.getElementById('path-arrow-start').value = 'arrow'; document.getElementById('path-arrow-end').value = 'arrow';
  const make = ({ width = 6, cap = 'butt', uniform = true, scaleX = 1, scaleY = scaleX, nodes } = {}) => {
    const path = P.makeEditablePath(nodes || [{ x: 0, y: 0, type: 'corner' }, { x: 200, y: 0, type: 'corner' }],
      { ...P.pathStyleFromPanel(), stroke: '#ff0000', strokeWidth: width, strokeLineCap: cap, strokeUniform: uniform, strokeDashArray: null, opacity: 1 });
    path.set({ left: 150, top: 150, scaleX, scaleY }); path.setCoords(); canvas.add(path); return path;
  };
  const toPage = (path, q) => fabric.util.transformPoint(new fabric.Point(q.x - path.pathOffset.x, q.y - path.pathOffset.y), path.calcTransformMatrix());
  const measure = (path, atStart = false) => {
    const [tip, a, b] = P.pathArrowGeometry(path, atStart).map(q => toPage(path, q));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return { length: Math.hypot(tip.x - mid.x, tip.y - mid.y), half: Math.hypot(a.x - b.x, a.y - b.y) / 2, tip, a, b, mid };
  };
  const near = (x, y, eps = 0.01) => Math.abs(x - y) <= eps;
  const clear = () => canvas.getObjects().filter(o => o.mfcId).forEach(o => canvas.remove(o));

  // ---- Geometry ----
  for (const scale of [0.25, 0.4, 1, 3]) {
    clear(); const path = make({ scaleX: scale }), m = measure(path), end = toPage(path, path.mfcPathNodes[1]);
    assert(`Scaled ${scale}×: the arrowhead is 24 × 10.8 page px (line 6 px) and its tip is on the end node`, near(m.length, 24) && near(m.half, 10.8) && near(m.tip.x, end.x) && near(m.tip.y, end.y),
      `${m.length.toFixed(2)} × ${m.half.toFixed(2)}`);
  }
  clear(); let path = make({ width: 1, scaleX: 0.3 });
  assert('A thin line keeps the 10 px minimum arrowhead at any size', near(measure(path).length, 10) && near(measure(path).half, 4.5));
  clear(); path = make({ scaleX: 2, scaleY: 0.5, nodes: [{ x: 0, y: 0, type: 'corner' }, { x: 100, y: 100, type: 'corner' }] });
  let m = measure(path);
  const axis = { x: m.tip.x - toPage(path, path.mfcPathNodes[0]).x, y: m.tip.y - toPage(path, path.mfcPathNodes[0]).y }, len = Math.hypot(axis.x, axis.y);
  const along = ((m.tip.x - m.mid.x) * axis.x + (m.tip.y - m.mid.y) * axis.y) / len;
  const across = Math.abs((m.a.x - m.b.x) * axis.x + (m.a.y - m.b.y) * axis.y) / len;
  assert('Stretched unevenly (2 × 0.5) along a diagonal: the arrowhead keeps its size and points along the line on the page', near(m.length, 24) && near(m.half, 10.8) && near(along, 24) && near(across, 0, 0.02),
    `${m.length.toFixed(2)} ${m.half.toFixed(2)} along ${along.toFixed(2)} across ${across.toFixed(3)}`);
  clear(); path = make(); const other = new fabric.Rect({ left: 600, top: 400, width: 20, height: 20, fill: '#00f' }); other.mfcId = 'arrow-other'; canvas.add(other);
  const group = new fabric.Group([path, other]); canvas.remove(path); canvas.remove(other); group.mfcId = 'arrow-group'; canvas.add(group);
  group.set({ scaleX: 0.5, scaleY: 0.5 }); group.setCoords();
  m = measure(path);
  assert('Inside a group scaled 0.5×, the arrowhead is still 24 × 10.8 page px', near(m.length, 24) && near(m.half, 10.8), `${m.length.toFixed(2)} × ${m.half.toFixed(2)}`);
  canvas.remove(group);
  clear(); path = make({ uniform: false, scaleX: 0.5 });
  assert('A path whose line scales with it keeps an arrowhead that scales too (12 × 5.4 at 0.5×)', near(measure(path).length, 12) && near(measure(path).half, 5.4));
  clear(); path = make();
  assert('At 1× the arrowhead is unchanged: 24 × 10.8 in path units, as before', JSON.stringify(P.pathArrowGeometry(path, false).map(q => [+q.x.toFixed(3), +q.y.toFixed(3)])) === JSON.stringify([[200, 0], [176, 10.8], [176, -10.8]]));
  const ends = P.pathStrokeCommands(path);
  assert('Butt caps: the line stops 3/4 of the head (18 px) before each tip too', ends && near(ends[0][1], 18) && near(ends.at(-1)[1], 182) && path.path.at(-1)[1] === 200, JSON.stringify(ends));
  path.mfcArrowStart = 'none'; path.mfcArrowEnd = 'none';
  assert('A path without arrowheads keeps its line commands', P.pathStrokeCommands(path) === null);
  clear(); path = make({ cap: 'round', scaleX: 0.5 });
  const trimmed = P.pathStrokeCommands(path);
  assert('Round caps: both arrow ends stop 18 page px (36 path units at 0.5×) before the tip; the path itself is unchanged', trimmed && near(trimmed[0][1], 36) && near(trimmed.at(-1)[1], 164) && path.path[0][1] === 0 && path.path.at(-1)[1] === 200,
    JSON.stringify(trimmed));
  path.mfcArrowStart = 'none';
  assert('Only ends with an arrowhead are pulled back', near(P.pathStrokeCommands(path)[0][1], 0) && near(P.pathStrokeCommands(path).at(-1)[1], 164));
  clear(); path = make({ cap: 'square', nodes: [{ x: 0, y: 0, type: 'corner', handleOut: { x: 60, y: -80 } }, { x: 200, y: 0, type: 'corner', handleIn: { x: 140, y: 80 } }] });
  const curve = P.pathStrokeCommands(path), last = curve.at(-1);
  const onCurve = q => { let best = Infinity; for (let i = 0; i <= 2000; i++) { const t = i / 2000, u = 1 - t;
    const x = u * u * u * 0 + 3 * u * u * t * 60 + 3 * u * t * t * 140 + t * t * t * 200, y = 3 * u * u * t * -80 + 3 * u * t * t * 80; best = Math.min(best, Math.hypot(x - q.x, y - q.y)); } return best; };
  const endPt = { x: last[5], y: last[6] }, startPt = { x: curve[0][1], y: curve[0][2] };
  assert('On a curve, both line ends stay on the curve, 18 px (straight distance) before each tip', last[0] === 'C' && curve.length === 2 &&
    onCurve(endPt) < 0.05 && onCurve(startPt) < 0.05 && near(Math.hypot(200 - endPt.x, endPt.y), 18, 0.1) && near(Math.hypot(startPt.x, startPt.y), 18, 0.1),
    JSON.stringify(curve));
  clear(); path = make({ nodes: [{ x: 0, y: 0, type: 'corner' }, { x: 200, y: 0, type: 'corner' }, { x: 220, y: 0, type: 'corner' }] });
  const short = P.pathStrokeCommands(path);
  assert('A short end segment (20 px) is shortened along the path: the line stops 18 px before the tip', near(short.at(-1)[1], 202) && short.length === 3 && near(short[0][1], 18), JSON.stringify(short));
  clear(); path = make({ width: 10, cap: 'round', nodes: [{ x: 0, y: 0, type: 'corner' }, { x: 3, y: 0, type: 'corner' }, { x: 390, y: 0, type: 'corner' }, { x: 400, y: 0, type: 'corner' }] });
  const stub = P.pathStrokeCommands(path);
  assert('A node right next to a tip (as double-click finishing used to add) is dropped: the line still stops 30 px (3/4 of a 40 px head) before each tip',
    stub.length === 2 && near(stub[0][1], 30) && near(stub[1][1], 370), JSON.stringify(stub));
  clear(); path = make({ nodes: [{ x: 0, y: 0, type: 'corner' }, { x: 20, y: 0, type: 'corner' }] });
  const tiny = P.pathStrokeCommands(path);
  assert('A path shorter than its heads loses at most half its length at each end', near(tiny[0][1], 10) && near(tiny.at(-1)[1], 10), JSON.stringify(tiny));

  // ---- Curves: the head follows the line under it, at any size ----
  // The head is aimed from the point of the curve one head length before the tip, so the middle of its base
  // lies on the drawn curve (it used to follow the tangent at the tip, and small or tightly bent arrows got a
  // head turned away from their line, even detached from it), and the line's cut end lies inside the head.
  const curveShapes = {
    hook: [{ x: 0, y: 220, type: 'smooth', handleOut: { x: 0, y: 0 } }, { x: 300, y: 180, type: 'smooth', handleIn: { x: 300, y: 0 } }],
    'steep end': [{ x: 0, y: 150, type: 'smooth', handleOut: { x: 200, y: 150 } }, { x: 300, y: 150, type: 'smooth', handleIn: { x: 200, y: -50 } }],
    'short handle': [{ x: 0, y: 200, type: 'smooth', handleOut: { x: 150, y: 200 } }, { x: 300, y: 100, type: 'smooth', handleIn: { x: 290, y: 180 } }],
    's-bend': [{ x: 0, y: 220, type: 'smooth', handleOut: { x: 250, y: 220 } }, { x: 300, y: 0, type: 'smooth', handleIn: { x: 50, y: 0 } }]
  };
  const bezierAt = (nodes, t) => { const [a, b] = nodes, c1 = a.handleOut, c2 = b.handleIn, u = 1 - t;
    return { x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y }; };
  const sideDistance = (q, p1, p2) => Math.abs((p2.x - p1.x) * (p1.y - q.y) - (p1.x - q.x) * (p2.y - p1.y)) / Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const insideTriangle = (q, [t, a, b]) => { const sgn = (p1, p2) => (q.x - p2.x) * (p1.y - p2.y) - (p1.x - p2.x) * (q.y - p2.y);
    const d1 = sgn(t, a), d2 = sgn(a, b), d3 = sgn(b, t); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); };
  for (const [name, nodes] of Object.entries(curveShapes)) for (const [scale, width] of [[1, 6], [0.4, 6], [0.2, 6], [1, 10], [0.4, 10]]) {
    clear(); path = make({ nodes: nodes.map(q => ({ ...q, handleIn: q.handleIn ? { ...q.handleIn } : null, handleOut: q.handleOut ? { ...q.handleOut } : null })), width, cap: 'round', scaleX: scale });
    const samples = [...Array(2001).keys()].map(i => toPage(path, bezierAt(nodes, i / 2000)));
    const offCurve = q => Math.min(...samples.map(p => Math.hypot(p.x - q.x, p.y - q.y)));
    const cut = P.pathStrokeCommands(path), ends = [{ x: cut[0][1], y: cut[0][2] }, { x: cut.at(-1).at(-2), y: cut.at(-1).at(-1) }].map(q => toPage(path, q));
    for (const atStart of [true, false]) {
      const tri = P.pathArrowGeometry(path, atStart).map(q => toPage(path, q)), base = { x: (tri[1].x + tri[2].x) / 2, y: (tri[1].y + tri[2].y) / 2 };
      const end = atStart ? ends[0] : ends[1], margin = Math.min(sideDistance(end, tri[0], tri[1]), sideDistance(end, tri[0], tri[2]));
      assert(`${name} at ${scale}×, width ${width}, ${atStart ? 'start' : 'end'}: the head's base sits on the curve and the line ends inside the head`,
        offCurve(base) < 0.3 && insideTriangle(end, tri) && margin >= width / 2 - 0.05,
        `base ${offCurve(base).toFixed(2)} px off the curve, line end inside ${insideTriangle(end, tri)}, ${margin.toFixed(2)} px from a side`);
    }
  }

  // ---- Finishing a path with a double-click ----
  const eventAt = (x, y, type, detail) => { const sp = fabric.util.transformPoint(new fabric.Point(x, y), canvas.viewportTransform), r = canvas.upperCanvasEl.getBoundingClientRect();
    return new MouseEvent(type, { clientX: r.left + sp.x, clientY: r.top + sp.y, buttons: type === 'mousedown' ? 1 : 0, detail }); };
  const tap = (x, y, detail) => { canvas.fire('mouse:down', { e: eventAt(x, y, 'mousedown', detail), target: null }); canvas.fire('mouse:up', { e: eventAt(x, y, 'mouseup', detail), target: null }); };
  clear(); MFC.setTool('path'); tap(100, 300, 1); tap(500, 240, 1); tap(500, 240, 2);
  const drawn = canvas.getActiveObject();
  canvas.fire('mouse:dblclick', { target: drawn, e: eventAt(500, 240, 'dblclick', 2) });
  assert('The double-click that finishes a path adds no node to it (it used to insert one 10 px before the tip) and does not enter node editing',
    drawn?.mfcShapeKind === 'path' && drawn.mfcPathNodes.length === 2 && !drawn.__mfcNodeEdit, JSON.stringify(drawn?.mfcPathNodes));
  canvas.fire('mouse:dblclick', { target: drawn, e: eventAt(300, 270, 'dblclick', 2) });
  assert('A later double-click on the path still inserts a node', drawn.mfcPathNodes.length === 3);
  MFC.exitPathEdit?.(drawn); canvas.discardActiveObject(); MFC.setTool('select');

  // ---- Pixels ----
  const ctx = canvas.getContext();
  const red = (x, y) => { const v = canvas.viewportTransform, d = ctx.getImageData(Math.round(x * v[0] + v[4]), Math.round(y * v[3] + v[5]), 1, 1).data; return d[0] > 150 && d[1] < 100 && d[2] < 100; };
  for (const [scale, cap] of [[0.4, 'butt'], [3, 'butt'], [1, 'round'], [0.4, 'square']]) {
    clear(); path = make({ scaleX: scale, cap }); canvas.discardActiveObject();
    const tip = toPage(path, path.mfcPathNodes[1]);
    // The canvas is the visible area (js/core/zoom.js): bring the tip into view before reading its pixels.
    Z.scrollToAnchor({ doc: tip, view: { x: canvas.getWidth() / 2, y: canvas.getHeight() / 2 } }); canvas.renderAll();
    let beyond = false; for (let d = 1; d <= 8; d += 0.5) if (red(tip.x + d, tip.y)) beyond = true;
    const headAt12 = [...Array(21).keys()].map(k => k - 10).filter(w => red(tip.x - 12, tip.y + w)).length; // about 2 × 5.4 px of red 12 px behind the tip
    const midX = (tip.x + toPage(path, path.mfcPathNodes[0]).x) / 2;
    const lineAt60 = [...Array(21).keys()].map(k => k - 10).filter(w => red(midX, tip.y + w)).length;  // the line itself, 6 px, at its middle
    assert(`Rendered at ${scale}× with ${cap} caps: nothing red past the tip, and the head is wider than the line (${headAt12} px against ${lineAt60} px)`,
      !beyond && headAt12 >= 9 && headAt12 <= 13 && lineAt60 >= 5 && lineAt60 <= 7, `${beyond} ${headAt12} ${lineAt60}`);
  }
  // Near the tip the head is narrower than the line: nothing red may show outside the triangle there.
  // Also at width 10, and with a node right next to the tip (arrows drawn before v0.1.19 have one).
  const stubNodes = [{ x: 0, y: 0, type: 'corner' }, { x: 190, y: 0, type: 'corner' }, { x: 200, y: 0, type: 'corner' }];
  for (const cap of ['butt', 'round', 'square']) for (const [scale, width, nodes] of [[0.4, 6], [1, 6], [1, 10], [1, 10, stubNodes], [0.4, 10, stubNodes]]) {
    clear(); path = make({ scaleX: scale, cap, width, nodes }); canvas.discardActiveObject();
    const tip = toPage(path, path.mfcPathNodes.at(-1)), size = Math.max(10, 4 * width);
    Z.scrollToAnchor({ doc: tip, view: { x: canvas.getWidth() / 2, y: canvas.getHeight() / 2 } }); canvas.renderAll(); // the tip in view
    const outside = [];
    for (let d = 1; d <= 1.5 * width; d++) { const half = 0.45 * size * d / size; for (let w = Math.ceil(half + 1.5); w <= width; w++) for (const sgn of [1, -1]) if (red(tip.x - d, tip.y + sgn * w)) outside.push([d, sgn * w]); }
    assert(`Rendered at ${scale}× with ${cap} caps, width ${width}${nodes ? ', a node 10 px before the tip' : ''}: no red outside the arrowhead behind the tip`, !outside.length, JSON.stringify(outside));
  }

  // ---- Resizing with the W field, and the SVG export ----
  clear(); path = make(); canvas.setActiveObject(path); MFC.refreshSelectionBar();
  const lock = document.getElementById('obj-lock-aspect'), lockWas = lock.checked; lock.checked = true;
  document.getElementById('obj-width').value = String(Math.round(path.getBoundingRect(true, true).width / 2.5)); MFC.applyObjectSizeFromFields('width');
  lock.checked = lockWas;
  m = measure(path);
  assert('Resizing the path to 40 % with the W field keeps the arrowhead at 24 × 10.8 page px', path.scaleX < 0.5 && near(m.length, 24) && near(m.half, 10.8), `${path.scaleX} ${m.length}`);
  canvas.discardActiveObject();
  const svg = (await MFC_EXPORT.buildSVG()).svg, doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const polys = [...doc.querySelectorAll('polygon')].map(p => p.getAttribute('points').trim().split(/\s+/).map(s => s.split(',').map(Number)));
  const sizeOf = pts => { const [t, a, b] = pts, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return [Math.hypot(t[0] - mid[0], t[1] - mid[1]), Math.hypot(a[0] - b[0], a[1] - b[1]) / 2]; };
  assert('The SVG export draws both arrowheads as polygons of 24 × 10.8 page px at that size', polys.length === 2 && polys.every(p => near(sizeOf(p)[0], 24, 0.02) && near(sizeOf(p)[1], 10.8, 0.02)),
    JSON.stringify(polys.map(sizeOf)));
  clear(); path = make({ cap: 'round', scaleX: 0.5 });
  const svg2 = (await MFC_EXPORT.buildSVG()).svg, d = new DOMParser().parseFromString(svg2, 'image/svg+xml').querySelector('path').getAttribute('d');
  const nums = d.match(/-?\d+(\.\d+)?/g).map(Number), endX = toPage(path, path.mfcPathNodes[1]).x, startX = toPage(path, path.mfcPathNodes[0]).x;
  assert('In the SVG export, a round-capped line stops 18 px (3/4 of the head) before each tip', near(nums[0], startX + 18, 0.02) && near(nums.at(-2), endX - 18, 0.02), d);
  clear();
  return checks;
}
