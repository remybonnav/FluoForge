/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The live 3D viewer of a 3D view (PI-T15): WebGL2, built into the browser, no library. It draws while you turn,
   zoom and pan a view (js/image/view3d-navigate.js); the page and every export use the exact CPU render instead
   (js/image/volume-model.js, MFC_TIFF.ensureView3D), never this.

   It follows the CPU renderer's rule (volume-model.js viewGeometry: the same march axis, the same planes of voxel
   centres, bilinear in each plane, maximum intensity or front-to-back blending with the opacity per slice
   thickness) and composites like the page (display range, gamma, invert, LUT, channels added), so what you see
   is what the page then shows, to rounding. Each channel is a 3D texture of half floats, its values scaled to
   0…1 between the volume's lowest and highest. A stack too large for GL_VIEWER.budget (or for the GPU's largest
   3D texture) is reduced for the viewer only (viewerSize, P5-T1): first in Z, groups of up to Z_FIRST slices,
   keeping X and Y at full size; then over 2 × 2, 4 × 4… pixels too. For a maximum-intensity view the group of
   slices keeps each pixel's brightest value (`pool: 'max'`): averaging them dimmed the viewer (a 900 × 900 × 316
   stack was 31 % darker than its panel), while the maximum keeps the front view exact. Blending averages them. */

import { groupPlane, viewGeometry } from './volume-model.js';

/** Bytes of 3D textures (2 bytes a voxel) the viewer may use; replaceable, so tests can make a stack too large. */
export const GL_VIEWER = { budget: 512 * 1024 * 1024 };
const Z_FIRST = 8; // slices grouped in Z before X and Y are reduced
export const MAX_CHANNELS = 8;

/** Whether this browser can draw the viewer. */
export function webgl2Available() {
  try { const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return false; gl.getExtension('WEBGL_lose_context')?.loseContext(); return true; } catch { return false; }
}

const VERTEX = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** The fragment shader for `n` channels (samplers cannot be indexed by a loop variable, so the code repeats). */
function fragmentSource(n) {
  const each = f => Array.from({ length: n }, (_, c) => f(c)).join('\n');
  return `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
${each(c => `uniform sampler3D uVol${c};`)}
uniform sampler2D uLut;
uniform vec4 uRegion;   // the frame pixels shown: x, y, width, height
uniform vec2 uBuffer;   // the drawing buffer's size
uniform vec4 uP1;       // f, fu, fv, g along b1
uniform vec4 uP2;       // along b2
uniform vec3 uN;        // planes along the march axis, b1, b2
uniform vec3 uDims;     // the textures' size
uniform mat3 uPerm;     // (k, b1, b2) -> (x, y, z) voxel indices
uniform bool uForward;
uniform int uMode;      // 0 maximum, 1 blending
uniform float uOpacity, uExponent;
uniform vec4 uChan[${n}];  // lowest, highest - lowest (the texture's scaling), min, max - min (display)
uniform vec4 uChan2[${n}]; // gamma, invert, level of an empty ray, integer data
uniform float uRow[${n}];  // the channel's row in the LUT texture
out vec4 outColor;

float level(float value, bool hit, int c, vec4 a, vec4 b) {
  float norm = hit ? clamp((value - a.z) / a.w, 0.0, 1.0) : b.z;
  if (b.x != 1.0) norm = pow(norm, b.x);
  if (b.y > 0.5) norm = 1.0 - norm;
  return floor(norm * 255.0 + 0.5);
}

void main() {
  float uc = uRegion.x + gl_FragCoord.x * (uRegion.z / uBuffer.x);
  float vc = uRegion.y + (uBuffer.y - gl_FragCoord.y) * (uRegion.w / uBuffer.y);
  float e1 = uP1.x + uc * uP1.y + vc * uP1.z, e2 = uP2.x + uc * uP2.y + vc * uP2.z;
  float lo = 0.0, hi = uN.x - 1.0;
  if (uP1.w == 0.0) { if (e1 < -0.5 || e1 > uN.y - 0.5) lo = hi + 1.0; }
  else { float a = (-0.5 - e1) / uP1.w, b = (uN.y - 0.5 - e1) / uP1.w; lo = max(lo, ceil(min(a, b) - 1e-5)); hi = min(hi, floor(max(a, b) + 1e-5)); }
  if (uP2.w == 0.0) { if (e2 < -0.5 || e2 > uN.z - 0.5) lo = hi + 1.0; }
  else { float a = (-0.5 - e2) / uP2.w, b = (uN.z - 0.5 - e2) / uP2.w; lo = max(lo, ceil(min(a, b) - 1e-5)); hi = min(hi, floor(max(a, b) + 1e-5)); }
  int count = int(hi - lo) + 1;
  bool hit = count > 0;
${each(c => `  float m${c} = -1.0, col${c} = 0.0, light${c} = 1.0;`)}
  for (int s = 0; s < 8192; s++) {
    if (s >= count) break;
    float k = uForward ? lo + float(s) : hi - float(s);
    vec3 tc = (uPerm * vec3(k, e1 + k * uP1.w, e2 + k * uP2.w) + 0.5) / uDims;
    bool opaque = true;
${each(c => `    {
      float t = texture(uVol${c}, tc).r;
      if (uMode == 0) m${c} = max(m${c}, t);
      else if (light${c} >= 1.0 / 4096.0) {
        float v = uChan[${c}].x + t * uChan[${c}].y;
        float a = uOpacity * clamp((v - uChan[${c}].z) / uChan[${c}].w, 0.0, 1.0);
        if (uExponent != 1.0) a = 1.0 - pow(1.0 - a, uExponent);
        col${c} += light${c} * a * v; light${c} *= 1.0 - a;
      }
      opaque = opaque && light${c} < 1.0 / 4096.0;
    }`)}
    if (uMode == 1 && opaque) break;
  }
  vec3 rgb = vec3(0.0);
${each(c => `  {
    float value = uMode == 0 ? uChan[${c}].x + m${c} * uChan[${c}].y : col${c};
    if (uMode == 0 && uChan2[${c}].w > 0.5) value = floor(value + 0.5);
    rgb += texelFetch(uLut, ivec2(int(level(value, hit, ${c}, uChan[${c}], uChan2[${c}])), int(uRow[${c}])), 0).rgb;
  }`)}
  outColor = vec4(min(rgb, vec3(1.0)), 1.0);
}`;
}

/**
 * How much the viewer's copy is reduced to fit the budget and the GPU: { f (x and y, a power of two), fz (slices
 * grouped), dims }. X and Y stay at full size while grouping up to Z_FIRST slices is enough (the depth is coarser,
 * the brightness and detail of each plane are kept); beyond that, X and Y are reduced too.
 */
export function viewerSize(width, height, sizeZ, channels, max3D, budget = GL_VIEWER.budget) {
  const minZ = Math.max(1, Math.ceil(sizeZ / max3D));
  let f = 1, fz = minZ;
  for (;; f *= 2) {
    const x = Math.ceil(width / f), y = Math.ceil(height / f), slices = Math.floor(budget / (x * y * 2 * channels)); // the most slices that fit
    fz = Math.max(minZ, slices >= 1 ? Math.ceil(sizeZ / slices) : sizeZ);
    while (fz > minZ && slices >= 1 && Math.ceil(sizeZ / (fz - 1)) <= slices) fz--; // the smallest grouping that fits
    if (f >= 64 || (x <= max3D && y <= max3D && slices >= 1 && fz <= Math.max(minZ, Z_FIRST))) break;
  }
  return { f, fz, dims: [Math.ceil(width / f), Math.ceil(height / f), Math.ceil(sizeZ / fz)] };
}

export class VolumeViewer {
  /** Throws when WebGL2 is not available. */
  constructor(canvasEl) {
    const gl = canvasEl.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl; this.canvas = canvasEl; this.programs = new Map(); this.textures = []; this.volume = null; this.lost = false;
    canvasEl.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    this.max3D = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE);
    this.lut = gl.createTexture();
  }

  program(n) {
    let entry = this.programs.get(n);
    if (entry) return entry;
    const gl = this.gl, shader = (type, source) => {
      const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('3D viewer shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fragmentSource(n)));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('3D viewer program: ' + gl.getProgramInfoLog(p));
    const names = ['uLut', 'uRegion', 'uBuffer', 'uP1', 'uP2', 'uN', 'uDims', 'uPerm', 'uForward', 'uMode', 'uOpacity', 'uExponent', 'uChan', 'uChan2', 'uRow',
      ...Array.from({ length: n }, (_, c) => 'uVol' + c)];
    entry = { p, at: Object.fromEntries(names.map(name => [name, gl.getUniformLocation(p, name)])) };
    this.programs.set(n, entry);
    return entry;
  }

  /**
   * Uploads a volume: { key, width, height, sizeZ, spacing, channels: [{ planes (Z planes), integer }], pool }. Nothing
   * is done when `key` is the one already uploaded. `pool` ('mean' or 'max') is how grouped slices are reduced.
   * Returns { f, fz }: how much it was reduced.
   */
  setVolume(spec) {
    if (this.volume && this.volume.key === spec.key) return this.volume.size;
    const gl = this.gl, { width, height, sizeZ } = spec;
    this.textures.forEach(t => gl.deleteTexture(t)); this.textures = [];
    const size = viewerSize(width, height, sizeZ, spec.channels.length, this.max3D), { f, fz, dims: [nx, ny, nz] } = size;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const ranges = spec.channels.map(ch => {
      let lo = Infinity, hi = -Infinity;
      for (const p of ch.planes) for (let i = 0; i < p.length; i++) { const v = p[i]; if (v < lo) lo = v; if (v > hi) hi = v; } // NaN never compares
      if (!(lo <= hi)) { lo = 0; hi = 1; }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R16F, nx, ny, nz);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_3D, name, value);
      const range = hi - lo || 1;
      for (let z = 0; z < nz; z++) {
        const slab = groupPlane(ch.planes, z * fz, Math.min(sizeZ, z * fz + fz), width, height, f, spec.pool);
        for (let i = 0; i < slab.length; i++) slab[i] = slab[i] === slab[i] ? (slab[i] - lo) / range : 0;
        gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, z, nx, ny, 1, gl.RED, gl.FLOAT, slab);
      }
      this.textures.push(tex);
      return { lo, range, integer: !!ch.integer };
    });
    this.volume = { key: spec.key, pool: spec.pool || 'mean', width, height, sizeZ, spacing: spec.spacing, dims: [nx, ny, nz], voxel: [width / nx, height / ny, spec.spacing * sizeZ / nz], ranges, size };
    return size;
  }

  /** The channels' display: [{ index (its volume channel), min, max, gamma, invert, lut (768 bytes), emptyLevel (0…1) }], the visible ones. */
  setDisplay(channels) {
    const gl = this.gl, shown = channels.slice(0, MAX_CHANNELS), rows = Math.max(1, shown.length), data = new Uint8Array(256 * rows * 4);
    shown.forEach((ch, r) => { for (let i = 0; i < 256; i++) { data.set(ch.lut.subarray(i * 3, i * 3 + 3), (r * 256 + i) * 4); data[(r * 256 + i) * 4 + 3] = 255; } });
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.display = shown;
  }

  /**
   * Draws the view into the bound framebuffer (the canvas when none), `width` × `height` pixels, showing the frame
   * pixels `region` [x, y, w, h]. view: { rotation, zoom, pan, frame, mode, opacity }.
   */
  draw(view, region, width, height) {
    const gl = this.gl, vol = this.volume, shown = this.display || [];
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!vol || !shown.length) return;
    const geo = viewGeometry({ dims: vol.dims, voxel: vol.voxel, rotation: view.rotation, zoom: view.zoom, pan: view.pan, frame: view.frame });
    const { p, at } = this.program(shown.length);
    gl.useProgram(p);
    shown.forEach((ch, c) => { gl.activeTexture(gl.TEXTURE1 + c); gl.bindTexture(gl.TEXTURE_3D, this.textures[ch.index]); gl.uniform1i(at['uVol' + c], 1 + c); });
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.lut); gl.uniform1i(at.uLut, 0);
    gl.uniform4f(at.uRegion, region[0], region[1], region[2], region[3]);
    gl.uniform2f(at.uBuffer, width, height);
    gl.uniform4f(at.uP1, geo.p1.f, geo.p1.fu, geo.p1.fv, geo.p1.g);
    gl.uniform4f(at.uP2, geo.p2.f, geo.p2.fu, geo.p2.fv, geo.p2.g);
    gl.uniform3f(at.uN, vol.dims[geo.axis], vol.dims[geo.b1], vol.dims[geo.b2]);
    gl.uniform3f(at.uDims, vol.dims[0], vol.dims[1], vol.dims[2]);
    const perm = new Float32Array(9);
    [geo.axis, geo.b1, geo.b2].forEach((axis, column) => { perm[column * 3 + axis] = 1; });
    gl.uniformMatrix3fv(at.uPerm, false, perm);
    gl.uniform1i(at.uForward, geo.forward ? 1 : 0);
    gl.uniform1i(at.uMode, view.mode === 'blend' ? 1 : 0);
    gl.uniform1f(at.uOpacity, view.opacity);
    gl.uniform1f(at.uExponent, geo.step / vol.spacing);
    const chan = [], chan2 = [];
    shown.forEach(ch => {
      const r = vol.ranges[ch.index];
      chan.push(r.lo, r.range, ch.min, (ch.max - ch.min) || 1);
      chan2.push(ch.gamma > 0 && Number.isFinite(ch.gamma) ? ch.gamma : 1, ch.invert ? 1 : 0, ch.emptyLevel, r.integer && view.mode !== 'blend' ? 1 : 0);
    });
    gl.uniform4fv(at.uChan, chan); gl.uniform4fv(at.uChan2, chan2);
    gl.uniform1fv(at.uRow, shown.map((_, r) => r));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * The whole frame drawn at `width` × `height`, as RGBA rows from the top (an ImageData's layout). Read back
   * through a pixel buffer once the GPU is done, so the page never waits for it (no stall).
   */
  async pixels(view, width, height) {
    const gl = this.gl, target = gl.createTexture(), fbo = gl.createFramebuffer(), pbo = gl.createBuffer();
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    let sync = null;
    try {
      this.draw(view, [0, 0, view.frame[0], view.frame[1]], width, height);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, width * height * 4, gl.STREAM_READ);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fbo); gl.deleteTexture(target);
    }
    await new Promise((resolve, reject) => {
      const poll = () => {
        if (this.lost || gl.isContextLost()) { reject(new Error('The 3D viewer lost its GPU context')); return; }
        const state = gl.clientWaitSync(sync, 0, 0);
        if (state === gl.WAIT_FAILED) reject(new Error('The 3D viewer could not read its picture'));
        else if (state === gl.TIMEOUT_EXPIRED) setTimeout(poll, 4);
        else resolve();
      };
      poll();
    }).finally(() => gl.deleteSync(sync));
    const bottomUp = new Uint8Array(width * height * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bottomUp);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(pbo);
    const out = new Uint8ClampedArray(bottomUp.length), row = width * 4;
    for (let y = 0; y < height; y++) out.set(bottomUp.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    return out;
  }

  dispose() {
    const gl = this.gl;
    this.textures.forEach(t => gl.deleteTexture(t)); this.textures = []; this.volume = null;
    gl.deleteTexture(this.lut);
    this.programs.forEach(({ p }) => gl.deleteProgram(p)); this.programs.clear();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
