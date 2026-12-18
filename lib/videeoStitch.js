// lib/videeoStitch.js — fMP4 stitch for 6videeo (from foxy-codelyrics). chunks are fragmented MP4 with identical
// encoder settings (video timescale 1000, audio 48000). Concatenating is
// just: keep ftyp+moov from chunk 0, drop them (and mfra) from the rest,
// and shift each fragment's tfdt decode time by the chunk's offset.
// No re-encode, no upload — this is what avoids Vercel's ~4.5MB request
// body limit that killed /api/stitch on full songs.
const TIMESCALE = { 1: 1000, 2: 48000 }; // trackId -> timescale (set at encode)

function* boxes(buf, start = 0, end = buf.length) {
  let o = start;
  while (o + 8 <= end) {
    let size = buf.readUInt32BE(o);
    const type = buf.toString('ascii', o + 4, o + 8);
    if (size === 1) size = Number(buf.readBigUInt64BE(o + 8));
    if (size < 8 || o + size > end) break;
    yield { type, start: o, size };
    o += size;
  }
}

function patchTfdt(buf, offsetSec) {
  if (!offsetSec) return buf;
  for (const moof of boxes(buf)) {
    if (moof.type !== 'moof') continue;
    for (const traf of boxes(buf, moof.start + 8, moof.start + moof.size)) {
      if (traf.type !== 'traf') continue;
      let trackId = 1, tfdt = null;
      for (const b of boxes(buf, traf.start + 8, traf.start + traf.size)) {
        if (b.type === 'tfhd') trackId = buf.readUInt32BE(b.start + 12);
        if (b.type === 'tfdt') tfdt = b;
      }
      if (!tfdt) continue;
      const add = BigInt(Math.round(offsetSec * (TIMESCALE[trackId] || 1000)));
      if (buf[tfdt.start + 8] === 1) {
        buf.writeBigUInt64BE(buf.readBigUInt64BE(tfdt.start + 12) + add, tfdt.start + 12);
      } else {
        buf.writeUInt32BE((buf.readUInt32BE(tfdt.start + 12) + Number(add)) >>> 0, tfdt.start + 12);
      }
    }
  }
  return buf;
}

// buffers: Buffer[] (node) — offsets: seconds each chunk starts at in final.
// Returns Buffer. In the browser use stitchFmp4Blob below.
export function stitchFmp4(buffers, offsets) {
  const parts = [];
  buffers.forEach((raw, i) => {
    const buf = patchTfdt(Buffer.from(raw), offsets[i] || 0);
    for (const b of boxes(buf)) {
      if (b.type === 'mfra') continue;
      if (i > 0 && (b.type === 'ftyp' || b.type === 'moov')) continue;
      parts.push(buf.subarray(b.start, b.start + b.size));
    }
  });
  return Buffer.concat(parts);
}
