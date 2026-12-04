/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* The live 3D viewer of browsers without WebGL2 (PI-T15): a computer without a graphics card (a virtual machine, a
   remote desktop), or a browser that turned WebGL off. Same use as js/image/volume-gl.js (setVolume, setDisplay,
   draw, pixels, dispose), drawn by the processor instead: from a copy of the stack reduced (as the WebGL one) to at most
   CPU_VIEWER.maxSide voxels across (CPU_VIEWER.voxels in all), rendered in the compositing workers (the page stays
   responsive) by the same renderView() as the exact render, and coloured as the page is (volume-model.js
   viewerRows). Navigation (js/image/view3d-navigate.js) draws it coarsely while the view moves and sharp when it
   stops. The panel and every export still use the exact render from the raw planes. */

import { viewerSize } from './volume-gl.js';
import { reduceVolume } from './volume-model.js';

/** The copy's limits and the largest picture's side; replaceable, so tests can draw at full resolution. */
export const CPU_VIEWER = { maxSide: 256, voxels: 8 * 1024 * 1024, largest: 1024 };

export class CpuVolumeViewer {
  constructor(canvasEl) {
    this.canvas = canvasEl; this.context = canvasEl.getContext('2d');
    if (!this.context) throw new Error('The 3D viewer cannot draw on this page');
    this.cpu = true; this.lost = false; this.volume = null; this.display = []; this.version = 0; this.drawn = null;
  }

  /** As VolumeViewer.setVolume: { key, width, height, sizeZ, spacing, channels: [{ planes, integer }], pool }; returns { f, fz }. */
  setVolume(spec) {
    // viewerSize() counts 2 bytes a voxel.
    const pool = spec.pool || 'mean', size = viewerSize(spec.width, spec.height, spec.sizeZ, spec.channels.length, CPU_VIEWER.maxSide, CPU_VIEWER.voxels * 2),
      key = `${spec.key}|${size.f}|${size.fz}|${pool}`;
    if (this.volume && this.volume.key === key) return this.volume.size;
    this.volume = { ...reduceVolume({ ...spec, key }, { ...size, pool }), size };
    this.version++;
    return size;
  }

  /** As VolumeViewer.setDisplay: [{ index, min, max, gamma, invert, lut }], the channels shown. */
  setDisplay(channels) {
    this.display = channels.map(({ index, min, max, gamma, invert, lut }) => ({ index, min, max, gamma, invert, lut }));
    this.version++;
  }

  /** The picture of the frame pixels `region` [x, y, w, h] at `width` × `height`: RGBA rows from the top. */
  render(view, region, width, height) {
    const v = { rotation: view.rotation.slice(), zoom: view.zoom, pan: view.pan.slice(), frame: view.frame.slice(), mode: view.mode, opacity: view.opacity };
    return MFC_TIFF.viewerPicture(this.volume, this.display, v, region.slice(), [width, height]);
  }

  /**
   * Draws the view on its canvas, `width` × `height` pixels (resized when the picture is there, so it never
   * flashes). Resolves to false, at once, when nothing changed since the last picture.
   */
  async draw(view, region, width, height) {
    const signature = JSON.stringify([view.rotation, view.zoom, view.pan, view.frame, view.mode, view.opacity, region, width, height, this.version]);
    if (!this.volume || signature === this.drawn) return false;
    const rgba = await this.render(view, region, width, height);
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    this.context.putImageData(new ImageData(rgba, width, height), 0, 0);
    this.drawn = signature;
    return true;
  }

  /** As VolumeViewer.pixels: the whole frame at `width` × `height`, rendered at most CPU_VIEWER.largest pixels across and scaled up. */
  async pixels(view, width, height) {
    const k = Math.min(1, CPU_VIEWER.largest / Math.max(width, height)), w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k));
    const rgba = await this.render(view, [0, 0, view.frame[0], view.frame[1]], w, h);
    if (w === width && h === height) return rgba;
    const small = document.createElement('canvas'), big = document.createElement('canvas');
    small.width = w; small.height = h; small.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
    big.width = width; big.height = height;
    const g = big.getContext('2d');
    g.drawImage(small, 0, 0, width, height);
    return g.getImageData(0, 0, width, height).data;
  }

  /** Forgets its last picture (a new navigation: never shows the view navigated before). */
  clear() { this.drawn = null; this.canvas.width = 1; this.canvas.height = 1; }

  dispose() { this.volume = null; this.display = []; this.drawn = null; }
}
