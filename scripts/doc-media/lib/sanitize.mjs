// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Remy Bonnavion
/* Writes a copy of an ImageJ TIFF for the manual's pictures with neutral channel names and none of the acquisition
   metadata: the ImageJ "info" text (where microscopes and Bio-Formats put the original file and experiment names),
   properties, ROIs, overlays and plots are left out; the display ranges and LUTs are kept, and every page's label
   becomes its channel's new name. The old metadata block is blanked. The pixels, the ImageJ description (dimensions,
   calibration, spacing) and the other tags are unchanged. The copy is made in a temporary folder; the original is never written to.
   Development tool only (scripts/doc-media). */
import { copyFileSync, openSync, readSync, writeSync, closeSync, fstatSync } from 'node:fs';

const TYPE = { info: 0x696e666f, labl: 0x6c61626c, rang: 0x72616e67, luts: 0x6c757473 };

/** Every page gets a label: as many as ImageJ's images= in the description (or the labels the file had). */
export function sanitizeImageJ(source, target, channelNames) {
  copyFileSync(source, target);
  const fd = openSync(target, 'r+');
  try {
    const head = Buffer.alloc(16); readSync(fd, head, 0, 16, 0);
    const le = head.toString('latin1', 0, 2) === 'II';
    const r16 = (b, o) => le ? b.readUInt16LE(o) : b.readUInt16BE(o), r32 = (b, o) => le ? b.readUInt32LE(o) : b.readUInt32BE(o);
    const w32 = (b, v, o) => le ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o);
    const ifd = r32(head, 4), nb = Buffer.alloc(2); readSync(fd, nb, 0, 2, ifd);
    const n = r16(nb, 0), entries = Buffer.alloc(n * 12); readSync(fd, entries, 0, n * 12, ifd + 2);
    let counts = null, data = null, description = '';
    for (let i = 0; i < n; i++) {
      const tag = r16(entries, i * 12), count = r32(entries, i * 12 + 4), value = r32(entries, i * 12 + 8);
      if (tag === 50838) counts = { i, count, value };
      if (tag === 50839) data = { i, count, value };
      if (tag === 270) { const d = Buffer.alloc(Math.min(count, 4096)); readSync(fd, d, 0, d.length, count > 4 ? value : ifd + 2 + i * 12 + 8); description = d.toString('latin1'); }
    }
    const pageCount = Number((/images=(\d+)/.exec(description) || [])[1] || 0);
    if (!counts || !data) return { pages: 0, kept: [] };
    const countBuf = Buffer.alloc(counts.count * 4);
    if (counts.count === 1) w32(countBuf, counts.value, 0); else readSync(fd, countBuf, 0, countBuf.length, counts.value);
    const sizes = Array.from({ length: counts.count }, (_, i) => r32(countBuf, i * 4));
    const meta = Buffer.alloc(data.count); readSync(fd, meta, 0, data.count, data.value);
    // The header: "IJIJ", then (type, count) pairs; the blocks follow in that order, one per count.
    const blocks = [];
    let off = sizes[0], k = 1;
    for (let h = 4; h < sizes[0]; h += 8) {
      const type = r32(meta, h), count = r32(meta, h + 4);
      for (let j = 0; j < count; j++, k++) { blocks.push({ type, bytes: meta.subarray(off, off + sizes[k]) }); off += sizes[k]; }
    }
    const labels = blocks.filter(b => b.type === TYPE.labl).length;
    const kept = blocks.filter(b => b.type === TYPE.rang || b.type === TYPE.luts);
    const utf16 = (s) => { const b = Buffer.from(s, 'utf16le'); if (!le) b.swap16(); return b; };
    const total = pageCount || labels;
    const newLabels = Array.from({ length: total }, (_, p) => ({ type: TYPE.labl, bytes: utf16(channelNames[p % channelNames.length]) }));
    const order = [...newLabels, ...kept.filter(b => b.type === TYPE.rang), ...kept.filter(b => b.type === TYPE.luts)];
    const groups = [];
    for (const b of order) { const g = groups[groups.length - 1]; if (g && g.type === b.type) g.count++; else groups.push({ type: b.type, count: 1 }); }
    const header = Buffer.alloc(4 + groups.length * 8);
    w32(header, 0x494a494a, 0);
    groups.forEach((g, i) => { w32(header, g.type, 4 + i * 8); w32(header, g.count, 8 + i * 8); });
    const newMeta = Buffer.concat([header, ...order.map(b => b.bytes)]);
    const newCounts = Buffer.alloc((order.length + 1) * 4);
    w32(newCounts, header.length, 0); order.forEach((b, i) => w32(newCounts, b.bytes.length, (i + 1) * 4));
    // Append both at the end (word-aligned) and point the two tags at them.
    let end = fstatSync(fd).size; if (end % 2) { writeSync(fd, Buffer.alloc(1), 0, 1, end); end++; }
    writeSync(fd, newMeta, 0, newMeta.length, end);
    const countsAt = end + newMeta.length + (newMeta.length % 2);
    writeSync(fd, newCounts, 0, newCounts.length, countsAt);
    const patch = Buffer.alloc(8);
    w32(patch, order.length + 1, 0); w32(patch, countsAt, 4); writeSync(fd, patch, 0, 8, ifd + 2 + counts.i * 12 + 4);
    w32(patch, newMeta.length, 0); w32(patch, end, 4); writeSync(fd, patch, 0, 8, ifd + 2 + data.i * 12 + 4);
    // The old block is no longer pointed at; blank it, so the copy holds none of its names at all.
    writeSync(fd, Buffer.alloc(data.count), 0, data.count, data.value);
    if (counts.count > 1) writeSync(fd, Buffer.alloc(counts.count * 4), 0, counts.count * 4, counts.value);
    return { pages: total, dropped: blocks.length - kept.length - labels, kept: kept.length };
  } finally { closeSync(fd); }
}
