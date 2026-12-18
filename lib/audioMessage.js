// lib/audioMessage.js — build a plain, downloadable WhatsApp audio message.
//
// Bug this fixes: audio downloads were sent with a hardcoded
// mimetype 'audio/mpeg' + fileName '.mp3' no matter what the APIs actually
// returned (several sources return M4A/AAC-in-MP4 or OGG/WebM bytes), wrapped
// in a contextInfo.externalAdReply "ad card" (mediaType 2, often with a null
// or oversized thumbnail). The bot owner's own phone shows/plays it from the
// local copy, but other recipients never receive a downloadable message
// (stuck on one tick). Fix: detect the real format from magic bytes, label
// mimetype/extension truthfully, ptt:false, and send a plain audio buffer
// with NO externalAdReply/contextInfo decoration.

export function detectAudioFormat(buf) {
  if (!buf || !Buffer.isBuffer(buf) || buf.length < 12) return null;
  // MP3: ID3 tag or MPEG frame sync
  if (buf.slice(0, 3).toString('ascii') === 'ID3') return { ext: 'mp3', mimetype: 'audio/mpeg' };
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return { ext: 'mp3', mimetype: 'audio/mpeg' };
  // MP4-family container (M4A/AAC): ftyp box at offset 4
  if (buf.slice(4, 8).toString('ascii') === 'ftyp') return { ext: 'm4a', mimetype: 'audio/mp4' };
  // OGG container (opus/vorbis)
  if (buf.slice(0, 4).toString('ascii') === 'OggS') return { ext: 'ogg', mimetype: 'audio/ogg' };
  // WebM/Matroska EBML header (YouTube opus audio often comes as webm)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { ext: 'webm', mimetype: 'audio/webm' };
  // WAV
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WAVE') return { ext: 'wav', mimetype: 'audio/wav' };
  // FLAC
  if (buf.slice(0, 4).toString('ascii') === 'fLaC') return { ext: 'flac', mimetype: 'audio/flac' };
  return null;
}

function cleanBase(name) {
  return String(name || 'audio').replace(/[^\w\s.-]/gi, '').substring(0, 50).trim() || 'audio';
}

// Plain audio message payload for sock.sendMessage(jid, payload, { quoted }).
export function buildAudioMessage(buffer, title) {
  const fmt = detectAudioFormat(buffer) || { ext: 'mp3', mimetype: 'audio/mpeg' };
  return {
    audio: buffer,
    mimetype: fmt.mimetype,
    ptt: false,
    fileName: `${cleanBase(title)}.${fmt.ext}`,
  };
}

// Same bytes as a document, truthfully labelled.
export function buildAudioDocumentMessage(buffer, title, caption) {
  const fmt = detectAudioFormat(buffer) || { ext: 'mp3', mimetype: 'audio/mpeg' };
  const msg = {
    document: buffer,
    mimetype: fmt.mimetype,
    fileName: `${cleanBase(title)}.${fmt.ext}`,
  };
  if (caption) msg.caption = caption;
  return msg;
}
