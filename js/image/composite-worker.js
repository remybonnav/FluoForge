/*
 * SPDX-License-Identifier: AGPL-3.0-only
 * Copyright (C) 2026 Remy Bonnavion
 */
/* Compositing worker (module worker). Runs js/image/composite-core.js off the main thread.

   Messages from the page:
     { id, type: 'composite', job }   job as for compositeImage(); each channel (and the alpha plane)
                                      carries `key`, and `data` unless the page believes the resampled
                                      plane is cached here. Replies { id, rgba } (transferred), or
                                      { id, miss: [keys] } when a plane without data is not cached.
     { id, type: 'project', zs, mode } replies { id, plane } (transferred): a Z projection.
     { id, type: 'histogram', plane }  replies { id, histogram } (counts transferred): planeHistogram().
     { id, type: 'despeckle', plane, width, height } replies { id, plane } (transferred): despeckle().
     { id, type: 'render3d', volumeKey, planes?, width, height, options, rows } replies { id, out } (transferred):
                                      rows of a 3D view of one channel (js/image/volume-model.js renderView). The
                                      worker keeps the last volume it was sent (its Z planes) for a minute, so the
                                      next camera of the same view sends none; without it, it replies { id, missing }.
     { id, type: 'viewer3d', volumeKey, volume?, display, view, region, size, rows } replies { id, rgba } (transferred):
                                      rows of the 3D viewer's picture without WebGL (volume-model.js viewerRows), from
                                      its smaller copy of the stack, kept apart from the volume above (a second slot)
                                      for a minute as well; without it, { id, missing }.
   Resampled planes of preview jobs (job.cache) are kept, least recently used first out, up to
   CACHE_BYTES, so a change of display settings sends no pixel data at all. */
import { compositeImage, resamplePlane, projectPlanes, planeHistogram, despeckle } from './composite-core.js';
import { renderView, viewerRows } from './volume-model.js';

const CACHE_BYTES = 384 * 1024 * 1024;
const cache = new Map();
let volume = null, volumeTimer = 0; // the 3D view volume last sent: { key, planes }
let viewer = null, viewerTimer = 0; // the 3D viewer's copy last sent (volume-model.js reduceVolume)
let cachedBytes = 0;

function remember(key, value) {
  if (cache.has(key)) return;
  cache.set(key, value);
  cachedBytes += value.data.byteLength + (value.coverage ? value.coverage.byteLength : 0);
  for (const [k, v] of cache) {
    if (cachedBytes <= CACHE_BYTES || k === key) break;
    cache.delete(k); cachedBytes -= v.data.byteLength + (v.coverage ? v.coverage.byteLength : 0);
  }
}

function composite(job) {
  const geometry = `${job.srcW}x${job.srcH}|${job.region.x},${job.region.y},${job.region.width},${job.region.height}|${job.dstW}x${job.dstH}|${job.rows ? job.rows.join('-') : 'all'}`;
  const planes = [...job.channels.filter(c => c.enabled), ...(job.alpha ? [job.alpha] : [])];
  const missing = planes.filter(p => !p.data && !cache.has(p.key + '|' + geometry)).map(p => p.key);
  if (missing.length) return { miss: missing };
  // compositeImage hands each channel's `data` to resample(); here that is the plane object
  // itself ({ key, data? }), so a cached plane needs no pixels.
  const resample = plane => {
    const key = plane.key + '|' + geometry;
    let r = cache.get(key);
    if (r) { cache.delete(key); cache.set(key, r); return r; } // most recently used last
    r = resamplePlane(plane.data, job.srcW, job.srcH, job.region, job.dstW, job.dstH, job.rows, job.dataRow0 || 0);
    if (job.cache) remember(key, r);
    return r;
  };
  const channels = job.channels.map(c => ({ ...c, data: c }));
  return { rgba: compositeImage({ ...job, channels, alpha: job.alpha || null }, resample) };
}

self.onmessage = ({ data: message }) => {
  try {
    if (message.type === 'composite') {
      const started = performance.now();
      const result = composite(message.job);
      if (result.miss) self.postMessage({ id: message.id, miss: result.miss });
      else self.postMessage({ id: message.id, rgba: result.rgba, ms: performance.now() - started }, [result.rgba.buffer]);
    } else if (message.type === 'project') {
      const plane = projectPlanes(message.zs, message.mode);
      self.postMessage({ id: message.id, plane }, [plane.buffer]);
    } else if (message.type === 'render3d') {
      if (message.planes) volume = { key: message.volumeKey, planes: message.planes };
      if (!volume || volume.key !== message.volumeKey) { self.postMessage({ id: message.id, missing: true }); return; }
      clearTimeout(volumeTimer);
      volumeTimer = setTimeout(() => { volume = null; }, 60000);
      const out = renderView(volume.planes, message.width, message.height, message.options, message.rows);
      self.postMessage({ id: message.id, out }, [out.buffer]);
    } else if (message.type === 'viewer3d') {
      if (message.volume) viewer = message.volume;
      if (!viewer || viewer.key !== message.volumeKey) { self.postMessage({ id: message.id, missing: true }); return; }
      clearTimeout(viewerTimer);
      viewerTimer = setTimeout(() => { viewer = null; }, 60000);
      const rgba = viewerRows(viewer, message.display, message.view, message.region, message.size, message.rows);
      self.postMessage({ id: message.id, rgba }, [rgba.buffer]);
    } else if (message.type === 'despeckle') {
      const plane = despeckle(message.plane, message.width, message.height);
      self.postMessage({ id: message.id, plane }, [plane.buffer]);
    } else if (message.type === 'histogram') {
      const histogram = planeHistogram(message.plane);
      self.postMessage({ id: message.id, histogram }, [histogram.counts.buffer]);
    } else if (message.type === 'forget') {
      for (const key of [...cache.keys()]) if (message.keys.some(k => key.startsWith(k + '|'))) {
        const v = cache.get(key); cache.delete(key); cachedBytes -= v.data.byteLength + (v.coverage ? v.coverage.byteLength : 0);
      }
    }
  } catch (error) {
    self.postMessage({ id: message.id, error: error.message || String(error) });
  }
};
