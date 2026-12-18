// lib/wolfFeatures.js — shared helpers for wolfsocket-native features.
// Every helper feature-detects and degrades to plain text / clear errors.
export const THEME_COLORS = ['royal-blue', 'red', 'emerald', 'green', 'pink', 'purple', 'default'];

export function isOwner(extra, msg) {
  if (msg?.key?.fromMe) return true;
  try {
    const v = typeof extra?.isOwner === 'function' ? extra.isOwner() : extra?.isOwner;
    if (v) return true;
    const s = typeof extra?.isSudo === 'function' ? extra.isSudo() : extra?.isSudo;
    return !!s;
  } catch { return false; }
}

export async function isGroupAdmin(sock, jid, msg, extra) {
  if (isOwner(extra, msg)) return true;
  try {
    const meta = await sock.groupMetadata(jid);
    const sender = String(msg.key.participant || msg.key.remoteJid || '').split('@')[0].split(':')[0];
    const p = (meta.participants || []).find((x) =>
      [x.id, x.lid, x.phoneNumber].filter(Boolean)
        .some((id) => String(id).split('@')[0].split(':')[0] === sender));
    return p?.admin === 'admin' || p?.admin === 'superadmin';
  } catch { return false; }
}

export function quotedContext(msg) {
  let m = msg?.message || {};
  for (let i = 0; i < 5; i++) {
    const inner = m.ephemeralMessage?.message || m.deviceSentMessage?.message
      || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message
      || m.viewOnceMessageV2Extension?.message || m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  for (const v of Object.values(m)) {
    if (v && typeof v === 'object' && v.contextInfo?.quotedMessage) return v.contextInfo;
  }
  return null;
}
export function firstFn(sock, names) {
  for (const n of names) if (typeof sock?.[n] === 'function') return sock[n].bind(sock);
  return null;
}

export function hasMarkdownTable(text) {
  if (typeof text !== 'string') return false;
  const lines = text.split('\n');
  for (let i = 0; i + 1 < lines.length; i++) {
    if (/^\s*\|.+\|\s*$/.test(lines[i]) &&
        /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes('-')) return true;
  }
  return false;
}

// Send an article card if supported, else plain text with link. Never throws.
export async function sendArticleCardSafe(sock, jid, card, fallbackText, quoted) {
  if (typeof sock?.sendArticleCard === 'function' && card?.title && card?.url) {
    try {
      const r = await sock.sendArticleCard(jid, card);
      if (r) return r;
    } catch { /* fall through */ }
  }
  return sock.sendMessage(jid, { text: fallbackText }, quoted ? { quoted } : undefined);
}

export function parseTableInput(text) {
  // Rows separated by ';' or newlines, cells by ',' or '|'
  const rows = String(text || '').split(/[;\n]/).map((r) => r.trim()).filter(Boolean)
    .map((r) => r.split(/[|,]/).map((c) => c.trim()));
  if (rows.length < 2) return null;
  const width = rows[0].length;
  if (width < 2 || rows.some((r) => r.length !== width)) return null;
  return { headers: rows[0], rows: rows.slice(1) };
}
