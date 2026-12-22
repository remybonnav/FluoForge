/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Versioned projects: immutable source blobs and recursive, pixel-free figure states.
   The file format is described in docs/PROJECT-FORMAT.md. */
const MFC_PROJECT = (() => {
  const FORMAT = 3;   // manifest.version
  const SCHEMA = 16;   // state.schema written by captureState; equals CURRENT_SCHEMA in js/migrations/index.js
  // Migrations are ES modules (pure functions on JSON), loaded the first time a project is opened.
  const MIGRATIONS_URL = new URL('migrations/index.js', document.currentScript?.src || new URL('js/', document.baseURI)).href;
  let migrations = null;
  // Vector panels (P3-T10) are drawn by an ES module, loaded the first time one is restored.
  const VECTOR_URL = new URL('image/vector.js', document.currentScript?.src || new URL('js/', document.baseURI)).href;
  const loadMigrations = () => (migrations ||= import(MIGRATIONS_URL).then(module => {
    if (module.CURRENT_SCHEMA !== SCHEMA) throw new Error(`js/migrations/index.js is at format ${module.CURRENT_SCHEMA}, js/project.js at ${SCHEMA}.`);
    return module;
  }));
  /** Brings a saved state up to the current schema (a no-op for current and newer states). */
  async function migrateState(state) { return (await loadMigrations()).migrateState(state); }
  const sources = new Map();
  const decoded = new Map();
  const uuid = () => crypto.randomUUID();
  let context = freshContext();
  let fileHandle = null;
  let busy = false;
  let restoring = false;
  // What the open figure holds that this version does not understand (from a newer FluoForge):
  // unknown state fields, the newer schema number, and objects it cannot draw. captureState puts
  // them back, so saving, undo and recovery keep them unchanged.
  let kept = { schema: null, fields: {}, objects: [] };
  const STATE_KEYS = ['schema', 'documentOpen', 'docProps', 'nextId', 'objects'];
  const MANIFEST_KEYS = ['format', 'version', 'projectId', 'appVersion', 'savedAt', 'currentVersionId', 'versions', 'sources'];
  // Keys serializeObject writes itself; anything else in a saved object that toObject does not
  // produce is a field this version does not know, kept on the object as ffUnknownFields.
  const WRITTEN_KEYS = ['type', 'objects', 'sourceId', 'workingScale', 'cropX', 'cropY', 'filters', 'display', 'clipPath'];
  function freshContext() {
    return { projectId: uuid(), versions: [], states: {}, currentVersionId: null,
      workingBaseVersionId: null, savedAt: 0, savedFingerprint: '' };
  }
  const copy = value => JSON.parse(JSON.stringify(value));
  async function hashBlob(blob) {
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  }
  async function registerSource(blob, raw, suppliedId) {
    if (!blob) throw new Error('The original image file is required to save this source.');
    const id = suppliedId || 'src-' + await hashBlob(blob);
    if (!sources.has(id)) sources.set(id, { id, name: blob.name || (raw && raw.fileName) || 'image.tif',
      type: blob.type || 'application/octet-stream', format: (raw && raw.sourceFormat) || 'tiff', blob });
    // A decoded image is kept for its views; a vector panel's source (P3-T10) has no channels.
    if (raw && raw.channels) decoded.set(id + '|' + (raw.decoder === 2 ? 2 : 1), raw);
    return id;
  }
  function propsFor(obj) { return [...Object.keys(obj).filter(k => k.startsWith('mfc') && k !== 'mfcIsPageBounds'), 'inverted', 'absolutePositioned']; }
  function serializeObject(obj, top = false) {
    let json;
    if (obj.mfcType === 'mfcImage' || obj.mfcType === 'mfcVector' || obj.type === 'group') {
      // Calling Image/Group.toObject would embed preview PNGs, including nested ones.
      json = fabric.Object.prototype.toObject.call(obj, propsFor(obj));
      json.type = obj.type;
    } else json = obj.toObject(propsFor(obj));
    // Fabric copies custom properties by reference: a path's points are edited in place (PI-T5), so a
    // History step or a save keeps its own copy of them.
    if (Array.isArray(json.mfcPathNodes)) json.mfcPathNodes = copy(json.mfcPathNodes);
    if (obj.mfcType === 'mfcVector') {
      // A vector panel (P3-T10): its SVG source, stored once; a type older versions keep without drawing.
      if (!obj.mfcVectorSource || !sources.has(obj.mfcVectorSource)) throw new Error('Missing original source for ' + obj.mfcFileName);
      Object.assign(json, { type: 'mfcVector', sourceId: obj.mfcVectorSource, cropX: obj.cropX || 0, cropY: obj.cropY || 0 });
    }
    if (obj.type === 'group') json.objects = obj.getObjects().map(o => serializeObject(o));
    if (obj.mfcType === 'mfcImage') {
      const entry = MFC.getRegistry()[obj.mfcId];
      if (!entry || !entry.sourceId || !sources.has(entry.sourceId)) throw new Error('Missing original source for ' + obj.mfcFileName);
      json.sourceId = entry.sourceId;
      json.workingScale = entry.workingScale;
      json.cropX = obj.cropX || 0; json.cropY = obj.cropY || 0;
      if (obj.filters?.length) json.filters = obj.filters.map(filter => filter.toObject());
      const raw = entry.rawImage;
      json.display = { channels: raw.channels.map(c => ({ enabled: c.enabled, color: c.color, min: c.min, max: c.max, name: c.name,
          gamma: Number.isFinite(c.gamma) && c.gamma > 0 ? c.gamma : 1, invert: !!c.invert,
          ...(typeof c.lut === 'string' && c.lut ? { lut: c.lut } : {}), ...(c.despeckle ? { despeckle: true } : {}) })),
        brightness: raw.brightness || 0, contrast: raw.contrast || 0,
        alphaEnabled: raw.alphaEnabled !== false, voxelSizeUm: raw.voxelSizeUm ?? null };
      // Which TIFF decoder made the channels: reopening uses the same one (schema 5).
      if (raw.sourceFormat === 'tiff') json.display.decoder = raw.decoder === 2 ? 2 : 1;
      if (raw.stack) Object.assign(json.display, { zMode: raw.zMode, zIndex: raw.zIndex, tIndex: raw.tIndex });
      // A 3D view of the stack (schema 11): its settings; its planes are rendered again from the raw planes.
      // rotation: a unit quaternion [x, y, z, w]; zoom: null when fitted to the frame; frame: null for the plane's size.
      // helpers (schema 16): the box, axes and floor grid drawn over it, widths in pt, the grid's spacing in µm (null: automatic).
      if (raw.stack && raw.view3d) {
        const v = raw.view3d, h = v.helpers; // always complete (normalizeView3D)
        json.display.view3d = { mode: v.mode, rotation: v.rotation.slice(), zoom: v.zoom ?? null, pan: v.pan.slice(), frame: v.frame ? v.frame.slice() : null, opacity: v.opacity, tIndex: v.tIndex,
          helpers: h ? { box: { ...h.box }, axes: { ...h.axes }, grid: { ...h.grid } } : { box: { show: false }, axes: { show: false }, grid: { show: false } } };
      }
      // Orthogonal views of the stack (schema 12): where they cut it and how they look; their planes are cut again
      // from the raw planes. x, y, center in source px; z, tIndex 0-based; thickness in planes; crosshair width in pt.
      if (raw.stack && raw.ortho) {
        const o = raw.ortho, c = o.crosshair;
        json.display.ortho = { x: o.x, y: o.y, z: o.z, tIndex: o.tIndex, thickness: o.thickness, crosshair: { show: !!c.show, color: c.color, width: c.width },
          gap: o.gap, gapColor: o.gapColor || '#000000', gapTransparent: o.gapTransparent === true, zoom: o.zoom, center: o.center.slice() }; // gapColor: schema 14, gapTransparent: schema 15
      }
    }
    if (obj.clipPath) json.clipPath = serializeObject(obj.clipPath);
    if (obj.ffUnknownFields) for (const [key, value] of Object.entries(obj.ffUnknownFields)) if (!(key in json)) json[key] = copy(value);
    // An object of a selection of several is stored with its place on the page, not in the selection. It keeps its
    // own origin (top-left): before 1.0.1 it was stored with its centre as origin, which the Crop tool and others,
    // reading left/top as the corner, took for a place half the object away once the state came back (undo, redo,
    // reopening, a paste). restoreTopObject sets such an object back to its top-left origin.
    if (top && obj.group?.type === 'activeSelection') {
      const m = obj.calcTransformMatrix();
      // A flipped object keeps its flip (P7-T3): decomposed as it is, a flip would come back as a half turn and the
      // other flip (the same look, another angle). m = T·R·S·K·F once the flip F is moved past the skew K, which
      // changes the skew's sign when one axis is flipped.
      const fx = !!obj.flipX !== !!obj.group.flipX, fy = !!obj.flipY !== !!obj.group.flipY;
      let page;
      if (!fx && !fy) {
        const d = fabric.util.qrDecompose(m);
        page = { scaleX: Math.abs(d.scaleX), scaleY: Math.abs(d.scaleY), angle: d.angle, skewX: d.skewX, skewY: 0, flipX: d.scaleX < 0, flipY: d.scaleY < 0 };
      } else {
        const d = fabric.util.qrDecompose(fabric.util.multiplyTransformMatrices(m, [fx ? -1 : 1, 0, 0, fy ? -1 : 1, 0, 0]));
        page = { scaleX: Math.abs(d.scaleX), scaleY: Math.abs(d.scaleY), angle: d.angle, skewX: fx !== fy ? -d.skewX : d.skewX, skewY: 0,
          flipX: fx !== (d.scaleX < 0), flipY: fy !== (d.scaleY < 0) };
      }
      const at = new fabric.Object({ width: obj.width, height: obj.height, strokeWidth: obj.strokeWidth, strokeUniform: obj.strokeUniform,
        originX: obj.originX, originY: obj.originY, ...page });
      at.setPositionByOrigin(new fabric.Point(m[4], m[5]), 'center', 'center');
      Object.assign(json, page, { originX: obj.originX, originY: obj.originY, left: at.left, top: at.top });
    }
    return json;
  }
  function captureState() {
    const objects = MFC.getCanvas().getObjects().filter(o => !o.mfcIsPageBounds && o.mfcId).map(o => serializeObject(o, true));
    for (const { index, json } of kept.objects) objects.splice(Math.min(index, objects.length), 0, copy(json));
    return { ...copy(kept.fields), schema: kept.schema ?? SCHEMA, documentOpen: MFC.hasDocument, docProps: copy(MFC.getDocProps()),
      nextId: MFC.getNextIdCounter(), objects };
  }
  // Projects saved before multi-page figures have no docProps.pages; they are one page.
  const pageCountOf = state => Math.max(1, Math.floor(state.docProps?.pages) || 1);
  // Each object of a state is written out once (P4-T4): its key is a hash of its JSON, kept for as long as
  // the object is. History steps share their unchanged objects (shareObjects), so a step costs only the
  // objects it changed. A state's objects are never changed in place once captured.
  const objectKeys = new WeakMap();
  /** A 53-bit hash (cyrb53) of a string, with its length. */
  function hashText(text) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ':' + text.length.toString(36);
  }
  /** The key of one object's JSON: equal keys, equal objects. Cached per object. */
  function objectKey(json) {
    let key = objectKeys.get(json);
    if (key === undefined) { key = hashText(JSON.stringify(json)); objectKeys.set(json, key); }
    return key;
  }
  /** Gives `state` the objects of `previous` that are unchanged (same mfcId, same key), so steps share them. */
  function shareObjects(previous, state) {
    if (!previous) return state;
    const before = new Map(previous.objects.filter(o => o.mfcId).map(o => [o.mfcId, o]));
    state.objects = state.objects.map(json => {
      const old = json.mfcId && before.get(json.mfcId);
      return old && old !== json && objectKey(old) === objectKey(json) ? old : json;
    });
    return state;
  }
  function fingerprint(state) {
    return JSON.stringify({schema:state.schema, documentOpen:state.documentOpen !== false,
      docProps:state.docProps && {...state.docProps, pages: pageCountOf(state)}, nextId:state.nextId}) + '|' + state.objects.map(objectKey).join(',');
  }
  /** A source decoded once per TIFF decoder version (images saved before schema 5 use decoder 1). */
  async function sourceRaw(id, decoder = 1) {
    const key = id + '|' + decoder;
    if (decoded.has(key)) return decoded.get(key);
    const source = sources.get(id);
    if (!source) throw new Error('Project source is missing: ' + id);
    const file = new File([source.blob], source.name, { type: source.type });
    const raw = source.format === 'raster' ? await MFC_TIFF.decodeRasterImage(file) : await MFC_TIFF.decodeFile(file, { decoder });
    decoded.set(key, raw);
    return raw;
  }
  const enliven = json => new Promise((resolve, reject) => {
    try { fabric.util.enlivenObjects([json], items => items[0] ? resolve(items[0]) : reject(new Error('Unsupported object: ' + json.type))); }
    catch (error) { reject(error); }
  });
  async function restoreObject(json, registry = MFC.getRegistry(), forExport = false) {
    const options = copy(json); delete options.objects; delete options.clipPath;
    delete options.display; delete options.sourceId; delete options.workingScale;
    let obj;
    if (json.mfcType !== 'mfcImage' && json.mfcType !== 'mfcVector' && !(json.type && fabric.util.getKlass(json.type, 'fabric'))) {
      const error = new Error(`This figure contains a "${json.mfcType || json.type || 'unknown'}" object from a newer FluoForge, which this version cannot draw.`);
      error.name = 'UnsupportedObject'; throw error;
    }
    if (json.mfcType === 'mfcImage') {
      const original = await sourceRaw(json.sourceId, json.display && json.display.decoder === 2 ? 2 : 1);
      const raw = { ...original, ...json.display,
        // Despeckle is written only when on (schema 10), so it comes from the state alone: the decoded file's
        // channel may be the very object an image just imported has edited.
        channels: original.channels.map((channel, i) => ({ ...channel, ...json.display.channels[i], despeckle: json.display.channels[i]?.despeckle === true })) };
      // A 3D view (schema 11): its settings checked and complete, and the Z step the image uses: typed on it
      // (mfcZStepUm), else the file's.
      if (raw.view3d) raw.view3d = { ...(await MFC_TIFF.loadVolume()).normalizeView3D(raw.view3d), zStepUm: Number(json.mfcZStepUm) > 0 ? Number(json.mfcZStepUm) : null };
      // Orthogonal views (schema 12): the same, checked against the stack (MFC_TIFF.ensureOrtho cuts the planes).
      if (raw.ortho && !raw.stack) delete raw.ortho; // not a stack (the file was changed): shown as an image
      if (raw.ortho) {
        const stackSize = { width: original.width, height: original.height }, s = raw.stack;
        raw.stackSize = stackSize;
        raw.ortho = { ...(await MFC_TIFF.loadOrtho()).normalizeOrtho(raw.ortho, { ...stackSize, sizeZ: s.sizeZ, sizeT: s.sizeT }), zStepUm: Number(json.mfcZStepUm) > 0 ? Number(json.mfcZStepUm) : null };
      }
      await MFC_TIFF.selectPlane(raw); // Z slice / projection and time frame saved with the object
      const workingScale = json.workingScale || MFC_TIFF.workingScale(raw.width, raw.height);
      obj = new fabric.Image(forExport ? document.createElement('canvas') : await MFC_TIFF.composite(raw, workingScale, null, null, null, { cache: true }), options);
      // A 3D view or orthogonal views remember the size of their picture, so a later change of size (a frame, a gap,
      // a depth) is taken as one after Undo, Redo, reopening or a paste too (P6-T7a).
      if (raw.stack && (raw.view3d || raw.ortho)) obj.__view3dGeometry = `${raw.width}x${raw.height}`;
      registry[json.mfcId] = { rawImage: raw, workingScale, sourceId: json.sourceId, sourceBlob: sources.get(json.sourceId).blob };
    } else if (json.mfcType === 'mfcVector') {
      delete options.type;
      obj = await (await import(VECTOR_URL)).restoreVector(json, options, forExport);
    } else if (json.type === 'group') {
      const children = [];
      for (const child of json.objects || []) children.push(await restoreObject(child, registry, forExport));
      obj = new fabric.Group(children, options, true); // saved children already use group-local coordinates
    } else {
      if (['text','textbox','i-text'].includes(json.type)) {
        const families = new Set([json.fontFamily]);
        const collect = value => {
          if (!value || typeof value !== 'object') return;
          if (value.fontFamily) families.add(value.fontFamily);
          Object.values(value).forEach(collect);
        };
        collect(json.styles);
        for (const family of families) if (family) {
          for (const style of ['normal','italic']) for (const weight of [400,700])
            await document.fonts.load(`${style} ${weight} 24px "${family.replace(/"/g,'')}"`);
        }
      }
      obj = await enliven(options);
    }
    // Copies: a History step's JSON is shared with other steps (P4-T4) and must not change when the object is edited.
    for (const key of Object.keys(json).filter(k => k.startsWith('mfc'))) obj[key] = json[key] && typeof json[key] === 'object' ? copy(json[key]) : json[key];
    // Fields from a newer version that toObject would drop are kept and written back unchanged.
    const written = forExport ? null : obj.mfcType === 'mfcImage' || obj.mfcType === 'mfcVector' || obj.type === 'group' ? fabric.Object.prototype.toObject.call(obj, propsFor(obj)) : obj.toObject(propsFor(obj));
    const unknown = written ? Object.keys(json).filter(key => !(key in written) && !WRITTEN_KEYS.includes(key)) : [];
    if (unknown.length) obj.ffUnknownFields = Object.fromEntries(unknown.map(key => [key, copy(json[key])]));
    if (json.clipPath) obj.clipPath = await restoreObject(json.clipPath, registry, forExport);
    if (obj.type === 'textbox') MFC.attachTextListeners(obj);
    if (['path','curve','polyline','line'].includes(obj.mfcShapeKind)) MFC.installPathControls(obj); // a line: two end handles, its scale baked in (P7-T4)
    // Lock flags are derived from mfcLocked/mfcPositionLocked rather than stored, so
    // loading, undo/redo and paste all end up with the same Fabric lock state.
    MFC.applyLockState(obj);
    obj.setCoords();
    return obj;
  }
  /** An object of the figure (not a group's part or a shape crop), restored from its JSON. FluoForge places such
   *  objects by their top-left corner; one stored with another origin (an object of a selection of several, before
   *  1.0.1) is set back to its top-left origin at exactly the same place, so the tools that read left/top as its
   *  corner (Crop, ...) find it where it is drawn. */
  async function restoreTopObject(json, registry = MFC.getRegistry()) {
    const obj = await restoreObject(json, registry);
    if (obj.originX !== 'left' || obj.originY !== 'top') {
      const center = obj.getCenterPoint();
      obj.set({ originX: 'left', originY: 'top' });
      obj.setPositionByOrigin(center, 'center', 'center');
      obj.setCoords();
    }
    return obj;
  }
  /** The mfcIds of an object, its group's children and their shape crops: its entries in the registry. */
  function idsOf(obj, ids = []) {
    if (obj.mfcId) ids.push(obj.mfcId);
    if (obj.type === 'group') obj.getObjects().forEach(o => idsOf(o, ids));
    if (obj.clipPath) idsOf(obj.clipPath, ids);
    return ids;
  }
  // What a move, a resize, a rotation or a flip changes: an object whose JSON differs only in these is set, not rebuilt.
  const TRANSFORM_KEYS = ['left', 'top', 'scaleX', 'scaleY', 'angle', 'flipX', 'flipY', 'skewX', 'skewY'];
  function transformOnly(a, b) {
    return Object.keys({ ...a, ...b }).every(k => TRANSFORM_KEYS.includes(k) || JSON.stringify(a[k]) === JSON.stringify(b[k]));
  }
  /** Undo and redo (P4-T4): restores `state` by difference with the figure on the canvas. An object whose
   *  JSON is unchanged is kept as it is (the same Fabric object, its registry entry, its drawn image), and so
   *  is one only moved, resized, rotated or flipped, which takes the step's place and size; the others are
   *  rebuilt, removed or added, and the stacking order becomes the state's. Returns false, having changed
   *  nothing, when the state cannot be restored that way (no figure open, or the figure closes). */
  async function restoreStateByDifference(state) {
    if (!MFC.hasDocument || state.documentOpen === false) return false;
    const canvas = MFC.getCanvas(), live = MFC.getRegistry();
    canvas.discardActiveObject(); // objects of a selection back in page coordinates
    const current = new Map();
    for (const obj of canvas.getObjects()) {
      if (obj.mfcIsPageBounds || !obj.mfcId) continue;
      try { const json = serializeObject(obj, true); current.set(obj.mfcId, { obj, json, key: hashText(JSON.stringify(json)) }); }
      catch (_) { /* cannot be written out (a missing source): rebuilt from the state */ }
    }
    // Prepare before changing anything, so a missing or corrupt source leaves the figure as it was.
    const registry = {}, objects = [], unsupported = [], moves = [];
    for (const [index, json] of state.objects.entries()) {
      const mine = json.mfcId && current.get(json.mfcId);
      if (mine && !objects.includes(mine.obj)) {
        const same = mine.key === objectKey(json), moved = !same && transformOnly(mine.json, json);
        if (same || moved) {
          // Unchanged, or only moved, resized, rotated or flipped: the object stays (its drawn image too).
          if (moved) moves.push({ obj: mine.obj, json, props: Object.fromEntries(TRANSFORM_KEYS.map(k => [k, json[k]])), was: Object.fromEntries(TRANSFORM_KEYS.map(k => [k, mine.obj[k]])) });
          for (const id of idsOf(mine.obj)) if (live[id]) registry[id] = live[id];
          objects.push(mine.obj);
          continue;
        }
      }
      try { objects.push(await restoreTopObject(json, registry)); }
      catch (error) { if (error.name !== 'UnsupportedObject') throw error; unsupported.push({ index, json: copy(json) }); }
    }
    // A moved object takes the step's place and size; one that would not then match the step exactly is rebuilt.
    try {
      for (const move of moves) {
        move.obj.set(move.props); move.obj.setCoords();
        if (hashText(JSON.stringify(serializeObject(move.obj, true))) !== objectKey(move.json)) {
          objects[objects.indexOf(move.obj)] = await restoreTopObject(move.json, registry);
          move.obj.set(move.was); move.obj.setCoords();
        }
      }
    } catch (error) { moves.forEach(move => { move.obj.set(move.was); move.obj.setCoords(); }); throw error; }
    kept = { schema: state.schema > SCHEMA ? state.schema : null,
      fields: Object.fromEntries(Object.entries(state).filter(([key]) => !STATE_KEYS.includes(key)).map(([k, v]) => [k, copy(v)])),
      objects: unsupported };
    const keep = new Set(objects), renderOnAddRemove = canvas.renderOnAddRemove;
    canvas.renderOnAddRemove = false; // one drawing at the end, not one per object
    try {
      canvas.getObjects().filter(o => !o.mfcIsPageBounds && !keep.has(o)).forEach(o => canvas.remove(o));
      Object.keys(live).forEach(k => delete live[k]); Object.assign(live, registry);
      if (JSON.stringify(MFC.getDocProps()) !== JSON.stringify(state.docProps)) MFC.applyDocProps(copy(state.docProps));
      MFC.setNextIdCounter(state.nextId || 1);
      // New objects are added (their 'added' work runs); every object then takes its place in the state's order,
      // above the page outlines and anything else that is not part of the figure.
      objects.filter(o => o.canvas !== canvas || !canvas.getObjects().includes(o)).forEach(o => canvas.add(o));
      const others = canvas.getObjects().filter(o => !keep.has(o));
      canvas._objects.splice(0, canvas._objects.length, ...others, ...objects);
    } finally { canvas.renderOnAddRemove = renderOnAddRemove; }
    MFC.setTool('select');
    syncDocPropsPanel(state.docProps);
    MFC.refreshLayersPanel(); MFC.refreshChannelPanel(); MFC.refreshScaleBarRefList();
    canvas.requestRenderAll();
    return true;
  }
  /** Restores `state` whole: every object rebuilt (opening a project or a version, recovery). */
  async function restoreStateWhole(state, resetHistory) {
    // Prepare before clearing so a missing/corrupt source cannot destroy the working canvas.
    const registry = {}, objects = [], unsupported = [];
    for (const [index, json] of state.objects.entries()) {
      try { objects.push(await restoreTopObject(json, registry)); }
      catch (error) { if (error.name !== 'UnsupportedObject') throw error; unsupported.push({ index, json: copy(json) }); }
    }
    kept = { schema: state.schema > SCHEMA ? state.schema : null,
      fields: Object.fromEntries(Object.entries(state).filter(([key]) => !STATE_KEYS.includes(key)).map(([k, v]) => [k, copy(v)])),
      objects: unsupported };
    const canvas = MFC.getCanvas();
    canvas.discardActiveObject(); canvas.clear();
    const live = MFC.getRegistry(); Object.keys(live).forEach(k => delete live[k]); Object.assign(live, registry);
    if (state.documentOpen === false) MFC.closeDocument();
    else MFC.applyDocProps(copy(state.docProps));
    MFC.setNextIdCounter(state.nextId || 1);
    objects.forEach(o => canvas.add(o));
    if (MFC.hasDocument) MFC.setTool('select');
    if (resetHistory) MFC.resetHistory();
    syncDocPropsPanel(state.docProps);
    MFC.refreshLayersPanel(); MFC.refreshChannelPanel(); MFC.refreshScaleBarRefList();
    canvas.requestRenderAll();
  }
  /** `reuse` (undo, redo and History panel jumps, P4-T4): by difference with the figure on the canvas. */
  async function restoreState(state, { resetHistory = true, reuse = false } = {}) {
    restoring = true;
    try {
      if (!(reuse && !resetHistory && await restoreStateByDifference(state))) await restoreStateWhole(state, resetHistory);
    } finally { restoring = false; }
    window.dispatchEvent(new Event('mfc:changed'));
  }
  function referencedSources(states) {
    const ids = new Set();
    const visit = obj => { if (obj.sourceId) ids.add(obj.sourceId); (obj.objects || []).forEach(visit); if (obj.clipPath) visit(obj.clipPath); };
    states.forEach(state => state.objects.forEach(visit));
    return [...ids];
  }
  function prepareSave(newVersion, name = '') {
    if (!MFC.hasDocument) throw new Error('Create or open a figure before saving.');
    if (!newVersion && context.currentVersionId && context.workingBaseVersionId !== context.currentVersionId)
      throw new Error('An earlier version is restored. Use Save As to create a new version without replacing the latest saved version.');
    const next = copy(context), state = captureState(), now = Date.now();
    let id = next.currentVersionId;
    // The first save of a migrated project must not overwrite the version it was opened from: that
    // state stays in versions/ exactly as it was read, and the migrated figure becomes a new version.
    const keepOriginal = next.originalVersionId && next.originalVersionId === id;
    if (newVersion || !id || keepOriginal) {
      id = uuid();
      next.versions.push({ id, timestamp: now, updatedAt: now,
        name: name.trim() || (keepOriginal ? 'Updated by FluoForge ' + MFC.getAppVersion() : ''), parentVersionId: next.workingBaseVersionId,
        statePath: 'versions/' + id + '.json' });
    } else next.versions.find(v => v.id === id).updatedAt = now;
    next.states[id] = state; next.currentVersionId = id; next.workingBaseVersionId = id;
    next.savedAt = now; next.savedFingerprint = fingerprint(state);
    delete next.originalVersionId;
    return next;
  }
  async function buildArchive(next) {
    const zip = new JSZip(), ids = referencedSources(Object.values(next.states));
    const sourceDefs = ids.map(id => {
      const source = sources.get(id);
      if (!source) throw new Error('Missing source ' + id);
      const path = 'sources/' + id + '.bin'; zip.file(path, source.blob, { compression: 'STORE' });
      return { id, path, name: source.name, type: source.type, format: source.format };
    });
    next.versions.forEach(version => zip.file(version.statePath, JSON.stringify(next.states[version.id])));
    zip.file('manifest.json', JSON.stringify({ ...next.manifestExtras, format: 'FluoForge', version: Math.max(FORMAT, next.formatVersion || 0), projectId: next.projectId,
      appVersion: MFC.getAppVersion(), savedAt: next.savedAt, currentVersionId: next.currentVersionId,
      versions: next.versions, sources: sourceDefs }));
    return zip.generateAsync({ type: 'blob', compression: 'STORE' });
  }
  function status(message) { document.getElementById('project-status').textContent = message; }
  /** Tells js/ui/recent.js (Recent projects, P4-T3) about a project file opened or saved with a handle. */
  function announceFile(handle) {
    if (handle) document.dispatchEvent(new CustomEvent('mfc:project-file', { detail: { handle, name: handle.name } }));
  }
  async function commitSave(next, handle) {
    context = next; if (handle !== undefined) fileHandle = handle;
    announceFile(handle);
    status('Saved ' + new Date(next.savedAt).toLocaleString());
    await MFC_AUTOSAVE.markSaved(next);
  }
  // New projects are saved as .fluoforge (a zip whose manifest.format is "FluoForge").
  // Opening detects zip, gzip and JSON from the content, so older names keep working.
  const PROJECT_EXTENSION = '.fluoforge';
  const SAVE_TYPES = [{ description: 'FluoForge project', accept: { 'application/zip': [PROJECT_EXTENSION] } }];
  const OPEN_TYPES = [{ description: 'FluoForge project (.fluoforge, or older .mfcproj.zip, .json and .gz)',
    accept: { 'application/zip': [PROJECT_EXTENSION, '.mfcproj.zip', '.zip'], 'application/json': ['.json'], 'application/gzip': ['.gz'] } }];
  async function saveProject(saveAs = false) {
    if (busy) return;
    if (!MFC.hasDocument) { MFC_UI.toast('Create or open a figure before saving.'); return; }
    if (!saveAs && context.currentVersionId && context.workingBaseVersionId !== context.currentVersionId) {
      MFC_UI.toast('Earlier version restored. Use Save As to create a new version.'); return;
    }
    busy = true;
    try {
      let handle = fileHandle;
      const filename = (MFC.getDocProps().name || 'figure').replace(/[\\/:*?"<>|]/g, '_') + PROJECT_EXTENSION;
      if (window.showSaveFilePicker && (!handle || saveAs)) {
        handle = await window.showSaveFilePicker({ suggestedName: filename, types: SAVE_TYPES });
        if (saveAs && fileHandle && await handle.isSameEntry(fileHandle))
          throw new Error('Save As needs a different file. The previous project file was not changed.');
      }
      MFC_UI.showSavingDialog('Saving project and versions…');
      const name = document.getElementById('version-name').value;
      const next = prepareSave(saveAs, name), blob = await buildArchive(next);
      if (handle) {
        const writable = await handle.createWritable();
        try { await writable.write(blob); await writable.close(); }
        catch (error) { await writable.abort().catch(() => {}); throw error; }
      } else MFC_EXPORT.download(blob, filename);
      await commitSave(next, handle);
      document.getElementById('version-name').value = '';
      MFC_UI.toast(handle ? 'Project saved.' : 'Project downloaded. This browser cannot overwrite a chosen file; keep the downloaded copy.');
    } catch (error) { if (error.name !== 'AbortError') { status('Save failed: ' + error.message); MFC_UI.toast(error.message); } }
    finally { busy = false; MFC_UI.hideSavingDialog(); }
  }
  /** Legacy projects embed images as data: URLs. They are decoded here, because the page's
   *  Content-Security-Policy (connect-src 'self') does not let fetch() read data: URLs. */
  async function legacyImageBlob(url) {
    const match = /^data:([^,]*?)(;base64)?,(.*)$/s.exec(url);
    if (!match) return (await fetch(url)).blob();
    const text = match[2] ? atob(match[3]) : match[3].replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    const bytes = Uint8Array.from(text, ch => ch.charCodeAt(0));
    return new Blob([bytes], { type: match[1] || 'application/octet-stream' });
  }
  async function migrateLegacy(project, zip, savedAt) {
    const migrateObject = async old => {
      // v2 top-level entries carry mfcType only, but children nested in a saved group
      // (scale bar rect/label, grouped text and shapes) are plain Fabric JSON whose
      // own type must be kept.
      let json = old.fabricJSON ? copy(old.fabricJSON) : { ...old, type: old.type || (old.mfcType === 'text' ? 'textbox' : old.mfcType) };
      for (const key of ['left','top','scaleX','scaleY','angle','width','height','cropX','cropY']) if (old[key] != null) json[key] = old[key];
      if (old.mfcId || json.mfcId || old.mfcType) json.mfcId = old.mfcId || json.mfcId || uuid();
      if (old.mfcType || json.mfcType) json.mfcType = old.mfcType || json.mfcType;
      if (json.mfcType === 'mfcImage') {
        let blob;
        if (old.imageArchivePath && zip) blob = await zip.file(old.imageArchivePath).async('blob');
        else if (old.fileBase64 || json.src) blob = await legacyImageBlob(old.fileBase64 || json.src);
        else throw new Error('Legacy project is missing an original image.');
        const sourceFormat = old.sourceFormat || (old.imageArchivePath || old.fileBase64 ? 'tiff' : 'raster');
        const file = new File([blob], old.fileName || json.mfcFileName || 'image.tif');
        const raw = sourceFormat === 'raster' ? await MFC_TIFF.decodeRasterImage(file) : await MFC_TIFF.decodeFile(file, { decoder: 1 });
        json.sourceId = await registerSource(file, raw); json.type = 'image';
        json.mfcFileName = old.fileName || json.mfcFileName || file.name;
        json.workingScale = MFC_TIFF.workingScale(raw.width, raw.height);
        json.display = { channels: old.channels || raw.channels.map(({ data, ...settings }) => settings),
          brightness: old.brightness || 0, contrast: old.contrast || 0,
          voxelSizeUm: old.voxelSizeUm ?? raw.voxelSizeUm, alphaEnabled: old.alphaEnabled !== false };
        for (const key of ['fileBase64','src','fileName','imageArchivePath','sourceFormat','channels','voxelSizeUm','brightness','contrast','alphaEnabled'])
          delete json[key];
      }
      if (json.objects) json.objects = await Promise.all(json.objects.map(migrateObject));
      return json;
    };
    // Schema 0: the legacy objects as plain Fabric JSON with registered sources. The remaining
    // fixes (scale bar length from its label, inset outlines in source pixels) are the pure
    // migration js/migrations/schema-0-to-1.js, run when the state is opened.
    const state = { schema: 0, docProps: project.docProps, nextId: project.nextId,
      objects: await Promise.all(project.objects.map(migrateObject)) };
    const next = freshContext(), id = uuid();
    Object.assign(next, { currentVersionId: id, workingBaseVersionId: id, savedAt,
      savedFingerprint: fingerprint(state), states: { [id]: state },
      versions: [{ id, timestamp: savedAt, updatedAt: savedAt, name: 'Original (imported from ' + (project.appVersion ? 'v' + project.appVersion : 'an older format') + ')',
        parentVersionId: null, statePath: 'versions/'+id+'.json' }] });
    return next;
  }
  async function readArchive(file) {
    const bytes = await file.arrayBuffer(), magic = new Uint8Array(bytes, 0, 2);
    let zip, manifest;
    if (magic[0] === 0x50 && magic[1] === 0x4b) {
      zip = await JSZip.loadAsync(bytes); manifest = JSON.parse(await zip.file('manifest.json').async('string'));
    } else {
      const blob = new Blob([bytes]);
      const text = magic[0] === 0x1f && magic[1] === 0x8b ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await blob.text();
      manifest = JSON.parse(text);
    }
    // Manifest versions 1 and 2 are the legacy formats (before 0.1.0). Their loader stays forever.
    if (!(manifest.version >= FORMAT)) {
      const next = await migrateLegacy(manifest, zip, file.lastModified || Date.now());
      next.projectId = 'legacy-' + await hashBlob(file); return next;
    }
    // A newer format is read with this version's reader: it loads what it understands.
    if (!zip || !Array.isArray(manifest.versions) || !Array.isArray(manifest.sources))
      throw new Error(`This project was saved by FluoForge ${manifest.appVersion ? 'v' + manifest.appVersion : '(a newer version)'} in a format this version cannot read. Open it with that version or a later one.`);
    const next = { ...manifest, states: {}, workingBaseVersionId: manifest.currentVersionId, formatVersion: manifest.version,
      manifestExtras: Object.fromEntries(Object.entries(manifest).filter(([key]) => !MANIFEST_KEYS.includes(key))) };
    for (const key of Object.keys(next.manifestExtras)) delete next[key];
    for (const source of manifest.sources) {
      const entry = zip.file(source.path); if (!entry) throw new Error('Missing source file: ' + source.name);
      const blob = await entry.async('blob');
      // Source ids are the SHA-256 of the original file; a mismatch means the copy is damaged.
      const hash = /^src-([0-9a-f]{64})$/.exec(source.id);
      if (hash && await hashBlob(blob) !== hash[1]) throw new Error(`The image ${source.name} inside this project is damaged: its bytes do not match its checksum.`);
      sources.set(source.id, { ...source, blob });
    }
    for (const version of manifest.versions) {
      const entry = zip.file(version.statePath); if (!entry) throw new Error('Missing version state: ' + version.id);
      next.states[version.id] = JSON.parse(await entry.async('string'));
    }
    if (!next.states[next.currentVersionId]) throw new Error('Missing current project version.');
    next.savedFingerprint = fingerprint(next.states[next.currentVersionId]);
    return next;
  }
  async function loadProject(file, handle = null) {
    if (busy) return; busy = true;
    try {
      // After half a second, "Opening figure.fluoforge…" until it is open (P6-T2); nothing for a quick one.
      await MFC_UI.whileWaiting(`Opening ${file && file.name ? file.name : 'the project'}…`, async () => {
        const next = await readArchive(file);
        const opened = await migrateState(next.states[next.currentVersionId]);
        await restoreState(opened.state); context = next; fileHandle = handle;
        if (opened.applied.length) {
          // The file's state stays untouched in context.states; the first save adds the migrated
          // figure as a new version instead of overwriting it (prepareSave). What was just opened
          // is, by definition, what the file holds, so it counts as saved.
          next.originalVersionId = next.currentVersionId;
          next.savedFingerprint = fingerprint(captureState());
        }
        // Newer means a later format or schema. App version numbers cannot tell: versions from before
        // the 0.1.0 reset were numbered 0.18 to 0.24, and any new kind of content bumps the schema anyway.
        const newer = opened.newer || next.formatVersion > FORMAT;
        status(newer ? newerNotice(next.appVersion) : 'Opened ' + file.name); document.querySelector('.document-start-modal')?.remove();
        if (newer) MFC_UI.toast(newerNotice(next.appVersion), { kind: 'warning' });
        announceFile(handle);
      });
    } catch (error) { status('Load failed: ' + error.message); throw error; }
    finally { busy = false; }
    await MFC_AUTOSAVE.offerRecovery(context.projectId);
  }
  const newerNotice = version => `Saved by FluoForge ${version ? 'v' + version : '(a newer version)'}; some content may not display.`;
  async function pickAndLoadProject() {
    try {
      if (!window.showOpenFilePicker) { document.getElementById('project-input').click(); return; }
      const [handle] = await window.showOpenFilePicker({ types: OPEN_TYPES });
      // Asked once the file is chosen: the file chooser needs the click that opened it.
      const file = await handle.getFile();
      await replaceFigure('opening another project', () => loadProject(file, handle));
    } catch (error) { if (error.name !== 'AbortError') MFC_UI.toast(error.message); }
  }
  async function createProject(props) {
    if (busy) throw new Error('Wait for the current project operation to finish.');
    if (MFC.hasDocument) await MFC_AUTOSAVE.checkpoint();
    busy = true;
    try {
      await restoreState({schema:SCHEMA, documentOpen:true, docProps:copy(props), nextId:1, objects:[]});
      context = freshContext(); fileHandle = null;
      status('New figure — not saved yet');
    } finally { busy = false; }
  }
  /** A new, unsaved figure from a template's state (P3-T6: its objects hold no image data). */
  async function createFromTemplate(state) {
    if (busy) throw new Error('Wait for the current project operation to finish.');
    if (state.objects.some(o => o.mfcType === 'mfcImage')) throw new Error('A template cannot hold images.');
    const migrated = (await migrateState(copy(state))).state;
    if (MFC.hasDocument) await MFC_AUTOSAVE.checkpoint();
    busy = true;
    try {
      await restoreState({ ...migrated, documentOpen: true });
      context = freshContext(); fileHandle = null;
      status('New figure from a template — not saved yet');
    } finally { busy = false; }
  }
  async function restoreVersion(id) {
    if (!context.states[id]) throw new Error('Version not found.');
    await MFC_AUTOSAVE.checkpoint();
    await restoreState((await migrateState(context.states[id])).state); context.workingBaseVersionId = id;
    status('Restored ' + (context.versions.find(v => v.id === id).name || 'version') + '. Use Save As to branch from this state.');
  }
  function showVersions() {
    const modal = document.createElement('div'); modal.className = 'modal-backdrop';
    const box = document.createElement('div'); box.className = 'modal versions-modal';
    const heading = document.createElement('h2'); heading.textContent = 'Project versions'; box.append(heading);
    for (const [index, version] of context.versions.entries()) {
      const row = document.createElement('div'); row.className = 'version-row';
      const label = document.createElement('span'); label.textContent = `${index+1}. ${version.name || 'Unnamed'} — ${new Date(version.updatedAt).toLocaleString()}${version.id === context.currentVersionId ? ' (latest)' : ''}`;
      const button = document.createElement('button'); button.textContent = 'Restore';
      button.onclick = async () => { try { await restoreVersion(version.id); modal.remove(); } catch (error) { MFC_UI.toast(error.message); } };
      row.append(label, button); box.append(row);
    }
    if (!context.versions.length) { const p = document.createElement('p'); p.textContent = 'No saved versions yet. Save Project creates version 1; Save As creates another version in a new file.'; box.append(p); }
    const close = document.createElement('button'); close.textContent = 'Close'; close.onclick = () => modal.remove(); box.append(close);
    modal.append(box); document.body.append(modal);
  }
  function adoptRecovery(next) { context = next; fileHandle = null; }
  /** True when the open figure differs from its last manual save (or was never saved and has content). */
  function hasUnsavedChanges() {
    if (!MFC.hasDocument) return false;
    try {
      const state = captureState();
      if (!context.currentVersionId) return state.objects.length > 0 || pageCountOf(state) > 1;
      return fingerprint(state) !== context.savedFingerprint;
    } catch (_) { return true; } // cannot tell: better to ask than to lose work
  }
  /** Before another figure replaces the open one (New figure, New from template, Open project, the sample figure,
   *  a recent project, a file the system opens with FluoForge). With nothing unsaved, `go` runs at once. Otherwise
   *  a dialog asks: Save (then go on, once the save is done), Don't save (go on) or Cancel (keep the figure).
   *  `doing` ends its question, for example "making a new figure". Resolves to go's result, or false. */
  function replaceFigure(doing, go) {
    if (!hasUnsavedChanges()) { try { return Promise.resolve(go()); } catch (error) { return Promise.reject(error); } }
    if (document.querySelector('.save-changes-modal')) return Promise.resolve(false);
    return new Promise((resolve, reject) => {
      const element = (tag, className, text) => { const e = document.createElement(tag); if (className) e.className = className; if (text) e.textContent = text; return e; };
      const backdrop = element('div', 'modal-backdrop save-changes-modal'), box = element('div', 'modal save-changes');
      box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-labelledby', 'save-changes-title'); box.setAttribute('aria-describedby', 'save-changes-text');
      const title = element('h2', null, 'Save changes?'); title.id = 'save-changes-title';
      const name = MFC.getDocProps().name || 'Untitled Figure';
      const text = element('p', null, context.currentVersionId
        ? `“${name}” has changes that are not saved. Save them before ${doing}?`
        : `“${name}” has not been saved. Save it before ${doing}?`);
      text.id = 'save-changes-text';
      const button = (label, id, tip, primary) => { const b = element('button', primary ? 'primary-button' : null, label); b.type = 'button'; b.id = id; b.title = tip; return b; };
      const discard = button("Don't save", 'save-changes-discard', 'Go on without saving: the changes since the last save are not kept in a project file');
      const cancel = button('Cancel', 'save-changes-cancel', 'Keep working on this figure (Esc)');
      const save = button('Save', 'save-changes-save', 'Save the project (to its file, or choose one), then go on', true);
      const row = element('div', 'btn-row'); row.append(discard, cancel, save);
      box.append(title, text, row); backdrop.append(box); document.body.append(backdrop);
      const close = () => backdrop.remove();
      const goOn = async () => { close(); try { resolve(await go()); } catch (error) { reject(error); } };
      const keep = () => { close(); resolve(false); };
      discard.addEventListener('click', goOn);
      cancel.addEventListener('click', keep);
      backdrop.addEventListener('click', event => { if (event.target === backdrop) keep(); });
      backdrop.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); keep(); } });
      save.addEventListener('click', async () => {
        [discard, cancel, save].forEach(b => { b.disabled = true; });
        await saveProject(false);
        // Not saved (the file chooser was cancelled, or the save failed and said why): the figure stays open.
        if (hasUnsavedChanges()) keep(); else goOn();
      });
      save.focus();
    });
  }
  return { SCHEMA, FORMAT, migrateState, registerSource, sources, captureState, restoreState, restoreObject, restoreTopObject, serializeObject, fingerprint, objectKey, shareObjects,
    referencedSources, prepareSave, buildArchive, commitSave, readArchive, saveProject, loadProject,
    pickAndLoadProject, createProject, createFromTemplate, restoreVersion, showVersions, status, adoptRecovery, hasUnsavedChanges, replaceFigure,
    get context() { return context; }, get suspended() { return restoring || busy; } };
})();
