// lib/chatTheme.js — chat theme / wallpaper on wolfsocket 1.0.1.
//
// 1.0.1 has no setGroupColorScheme/setGroupWallpaper and its WAProto has
// no ChatThemeSetting, so relayMessage would silently drop the setting.
// This implements the same wire format the newer library uses
// (CHAT_THEME_SETTING protocol message, type 34, chatThemeSetting field
// 30) by wrapping ProtocolMessage.encode to append the manually encoded
// field, then relaying through the normal encrypted relayMessage path.
// Verified locally: bytes produced on 1.0.1 decode correctly with the
// newer proto.
//
// Live finding (2026-12-16): colour theme applied, but a custom
// wallpaper said "set" and never showed. Comparing 1.1.0 (where
// wallpaper worked) against this manual path found three gaps:
//  1. 1.1.0 relayMessage tags the enc node mediatype="chat_theme"
//     ("the server only applies it when the stanza carries mediatype
//     'chat_theme'"); 1.0.1 getMediaType() returns '' for a protocol
//     message, so no marker was sent. Group sends below therefore
//     relay manually, mirroring 1.0.1's group branch + the marker.
//  2. dimLevel 0 was omitted (truthiness check); 1.1.0 always encodes
//     it. Presence now matches.
//  3. The image went up as-is (860KB 1254x1254 PNG in the live test);
//     official clients upload a small JPEG. Images are now converted
//     to JPEG (max 1280px side) when sharp is available.
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  proto, encryptedStream, generateMessageIDV2, encodeWAMessage,
  encodeSignedDeviceIdentity, isHostedLidUser, isHostedPnUser,
  MEDIA_PATH_MAP, MEDIA_HKDF_KEY_MAPPING,
} from 'wolfsocket';

// ---- manual protobuf encoding for ChatThemeSetting ----
const varint = (n) => {
  let x = BigInt(n);
  const b = [];
  while (x > 127n) { b.push(Number(x & 127n) | 128); x >>= 7n; }
  b.push(Number(x));
  return Buffer.from(b);
};
const tag = (f, w) => varint((f << 3) | w);
const lenField = (f, buf) => Buffer.concat([tag(f, 2), varint(buf.length), buf]);
const strField = (f, s) => lenField(f, Buffer.from(String(s)));
const bytesField = (f, b) => lenField(f, Buffer.from(b));
const boolField = (f, v) => Buffer.concat([tag(f, 0), varint(v ? 1 : 0)]);
const i64Field = (f, v) => Buffer.concat([tag(f, 0), varint(v)]);
const floatField = (f, v) => {
  const b = Buffer.alloc(4);
  b.writeFloatLE(v);
  return Buffer.concat([tag(f, 5), b]);
};

export function encodeChatThemeSetting(s = {}) {
  const parts = [];
  if (s.settingTimestampMs != null) parts.push(i64Field(1, s.settingTimestampMs));
  if (s.clearTheme != null) parts.push(boolField(2, s.clearTheme));
  if (s.colorSchemeId) parts.push(strField(3, s.colorSchemeId));
  if (s.defaultWallpaper) {
    parts.push(lenField(10, boolField(1, s.defaultWallpaper.isDoodleEnabled !== false)));
  }
  if (s.customImage) {
    const c = s.customImage;
    const p = [
      strField(1, c.directPath),
      bytesField(2, c.mediaKey),
      bytesField(3, c.fileEncSha256),
      bytesField(4, c.fileSha256),
    ];
    if (c.dimLevel != null) p.push(floatField(5, c.dimLevel));
    parts.push(lenField(13, Buffer.concat(p)));
  }
  return Buffer.concat(parts);
}

let patched = false;
export function ensureChatThemeProto() {
  if (patched) return;
  patched = true;
  // Register the wallpaper media type the newer library defines.
  if (MEDIA_PATH_MAP && !MEDIA_PATH_MAP['chat-wallpaper-image']) {
    MEDIA_PATH_MAP['chat-wallpaper-image'] = '/mms/chat-wallpaper-image';
  }
  if (MEDIA_HKDF_KEY_MAPPING && !MEDIA_HKDF_KEY_MAPPING['chat-wallpaper-image']) {
    MEDIA_HKDF_KEY_MAPPING['chat-wallpaper-image'] = 'Chat Wallpaper';
  }
  const PM = proto?.Message?.ProtocolMessage;
  // Only patch when the proto lacks the field (1.0.1); newer builds encode natively.
  if (!PM || PM.encode?.__foxyChatTheme) return;
  const orig = PM.encode;
  const wrapped = function (m, w) {
    w = orig.call(this, m, w);
    if (m?.chatThemeSetting && w && typeof w.uint32 === 'function') {
      w.uint32((30 << 3) | 2).bytes(encodeChatThemeSetting(m.chatThemeSetting));
    }
    return w;
  };
  wrapped.__foxyChatTheme = true;
  PM.encode = wrapped;
}

// Group relay mirroring wolfsocket 1.0.1's relayMessage group branch,
// plus the one thing 1.1.0 adds for chat themes: mediatype="chat_theme"
// on the enc node (and on sender-key distribution participant nodes).
// 1.0.1 relayMessage cannot produce that marker (getMediaType returns
// '' for protocol messages), and without it the server/clients drop a
// custom wallpaper silently. Throws before sending if any piece the
// manual relay needs is missing, so the caller can fall back.
async function relayGroupThemeSetting(sock, jid, message, messageId) {
  const meId = sock.user?.id;
  const meLid = sock.user?.lid;
  if (!meId || typeof sock.sendNode !== 'function'
    || typeof sock.groupMetadata !== 'function'
    || typeof sock.getUSyncDevices !== 'function'
    || typeof sock.assertSessions !== 'function'
    || typeof sock.signalRepository?.encryptGroupMessage !== 'function'
    || typeof sock.signalRepository?.encryptMessage !== 'function'
    || !sock.authState?.keys) {
    throw new Error('manual group relay unavailable');
  }
  const extraAttrs = { mediatype: 'chat_theme' };
  const send = async () => {
    const groupData = await sock.groupMetadata(jid);
    const participantsList = (groupData?.participants || []).map((p) => p.id).filter(Boolean);
    const senderKeyResult = await sock.authState.keys.get('sender-key-memory', [jid]);
    const senderKeyMap = senderKeyResult?.[jid] || {};
    const devices = await sock.getUSyncDevices(participantsList, true, false);
    const addressingMode = groupData?.addressingMode || 'lid';
    const senderIdentity = addressingMode === 'lid' && meLid ? meLid : meId;
    const bytes = encodeWAMessage(message);
    const { ciphertext, senderKeyDistributionMessage } =
      await sock.signalRepository.encryptGroupMessage({
        group: jid, data: bytes, meId: senderIdentity,
      });
    const recipients = [];
    for (const device of devices || []) {
      const deviceJid = device.jid;
      if (!deviceJid || senderKeyMap[deviceJid]) continue;
      if (device.device === 99) continue;
      if (typeof isHostedLidUser === 'function' && isHostedLidUser(deviceJid)) continue;
      if (typeof isHostedPnUser === 'function' && isHostedPnUser(deviceJid)) continue;
      recipients.push(deviceJid);
    }
    const content = [];
    let shouldIncludeDeviceIdentity = false;
    if (recipients.length && senderKeyDistributionMessage) {
      await sock.assertSessions(recipients);
      const skdmBytes = encodeWAMessage({
        senderKeyDistributionMessage: {
          axolotlSenderKeyDistributionMessage: senderKeyDistributionMessage,
          groupId: jid,
        },
      });
      const nodes = [];
      for (const recipientJid of recipients) {
        try {
          const { type, ciphertext: enc } =
            await sock.signalRepository.encryptMessage({ jid: recipientJid, data: skdmBytes });
          if (type === 'pkmsg') shouldIncludeDeviceIdentity = true;
          nodes.push({
            tag: 'to',
            attrs: { jid: recipientJid },
            content: [{ tag: 'enc', attrs: { v: '2', type, ...extraAttrs }, content: enc }],
          });
          senderKeyMap[recipientJid] = true;
        } catch { /* one device failing must not block the rest */ }
      }
      if (nodes.length) content.push({ tag: 'participants', attrs: {}, content: nodes });
    }
    content.push({
      tag: 'enc',
      attrs: { v: '2', type: 'skmsg', ...extraAttrs },
      content: ciphertext,
    });
    await sock.authState.keys.set({ 'sender-key-memory': { [jid]: senderKeyMap } });
    const attrs = {
      id: messageId,
      to: jid,
      type: 'media',
      addressing_mode: addressingMode,
    };
    if (groupData?.ephemeralDuration > 0) {
      attrs.expiration = groupData.ephemeralDuration.toString();
    }
    if (shouldIncludeDeviceIdentity && sock.authState.creds?.account
      && typeof encodeSignedDeviceIdentity === 'function') {
      content.push({
        tag: 'device-identity',
        attrs: {},
        content: encodeSignedDeviceIdentity(sock.authState.creds.account, true),
      });
    }
    await sock.sendNode({ tag: 'message', attrs, content });
  };
  // Same key transaction relayMessage uses, so the sender-key ratchet
  // cannot race a concurrent group send.
  if (typeof sock.authState.keys.transaction === 'function') {
    await sock.authState.keys.transaction(send, meId);
  } else {
    await send();
  }
}

async function relayThemeSetting(sock, jid, setting) {
  if (!sock || typeof sock.relayMessage !== 'function') {
    throw new Error('Chat theme changes require a connected socket');
  }
  ensureChatThemeProto();
  const message = {
    protocolMessage: { type: 34, chatThemeSetting: setting },
  };
  const messageId = generateMessageIDV2(sock.user?.id);
  if (jid.endsWith('@g.us')) {
    try {
      await relayGroupThemeSetting(sock, jid, message, messageId);
      console.log('[THEME] group relay mediatype=chat_theme sent');
      return { key: { remoteJid: jid, fromMe: true, id: messageId } };
    } catch (e) {
      console.error('[THEME] manual group relay failed, falling back:', e?.message || e);
    }
  }
  await sock.relayMessage(jid, message, {
    messageId,
    additionalAttributes: { type: 'media', mediatype: 'chat_theme' },
  });
  return { key: { remoteJid: jid, fromMe: true, id: messageId } };
}

// Official clients upload wallpapers as small JPEGs; a large PNG can be
// silently ignored by recipients. Convert when sharp is available
// (same deep-extract lookup the sticker code uses); otherwise send the
// original bytes rather than failing the command.
let sharpPromise = null;
function loadSharp() {
  if (!sharpPromise) {
    sharpPromise = (async () => {
      try { const m = await import('sharp'); return m.default || m; } catch {}
      try {
        const { createRequire } = await import('node:module');
        const req = createRequire(import.meta.url);
        let dir = path.dirname(fileURLToPath(import.meta.url));
        const candidates = [];
        for (let i = 0; i < 40 && dir !== '/'; i++) {
          candidates.push(path.join(dir, 'node_modules', 'sharp'));
          dir = path.dirname(dir);
        }
        candidates.push(path.join(process.cwd(), 'node_modules', 'sharp'));
        for (const c of candidates) {
          try { const m = req(c); return m.default || m; } catch {}
        }
      } catch {}
      return null;
    })();
  }
  return sharpPromise;
}

export async function prepareWallpaperImage(image) {
  let buffer = null;
  if (Buffer.isBuffer(image)) buffer = image;
  else {
    const url = typeof image === 'string' ? image : image?.url;
    if (!url) return image;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) return image;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > 15 * 1024 * 1024) return image;
      buffer = buf;
    } catch { return image; }
  }
  const sharp = await loadSharp();
  if (!sharp) {
    console.error('[THEME] sharp unavailable, wallpaper sent as original bytes');
    return buffer;
  }
  try {
    const out = await sharp(buffer, { limitInputPixels: 64 * 1024 * 1024 })
      .rotate()
      .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    console.log(`[THEME] wallpaper prepared jpeg ${buffer.length} -> ${out.length} bytes`);
    return out;
  } catch (e) {
    console.error('[THEME] wallpaper jpeg convert failed, original bytes:', e?.message || e);
    return buffer;
  }
}

export function colorSchemeIdFor(choice) {
  const name = String(choice || '').trim();
  if (!name || name.toLowerCase() === 'default') return null;
  if (name.includes('@')) return name;
  const titled = name.split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('-');
  return `${titled}@Tonal`;
}

export async function setChatColorScheme(sock, jid, choice) {
  const id = colorSchemeIdFor(choice);
  if (!id) return clearChatTheme(sock, jid);
  // Prefer native API if a future socket provides it.
  const native = jid.endsWith('@g.us') ? sock.setGroupColorScheme : sock.setDirectChatColorScheme;
  if (typeof native === 'function') {
    return native.call(sock, jid, id, { scope: 'everyone', allowUnverifiedPartialUpdate: true });
  }
  return relayThemeSetting(sock, jid, {
    settingTimestampMs: Date.now(),
    colorSchemeId: id,
  });
}

export async function clearChatTheme(sock, jid) {
  if (typeof sock.clearChatTheme === 'function') return sock.clearChatTheme(jid);
  return relayThemeSetting(sock, jid, {
    settingTimestampMs: Date.now(),
    clearTheme: true,
  });
}

export async function resetChatWallpaper(sock, jid) {
  const native = jid.endsWith('@g.us') ? sock.resetGroupWallpaper : sock.resetDirectChatWallpaper;
  if (typeof native === 'function') return native.call(sock, jid);
  return relayThemeSetting(sock, jid, {
    settingTimestampMs: Date.now(),
    defaultWallpaper: { isDoodleEnabled: true },
  });
}

export async function setChatWallpaper(sock, jid, image) {
  const native = jid.endsWith('@g.us') ? sock.setGroupWallpaper : sock.setDirectChatWallpaper;
  if (typeof native === 'function') return native.call(sock, jid, image);
  if (!sock || typeof sock.waUploadToServer !== 'function') {
    throw new Error('Custom wallpapers require a connected socket');
  }
  ensureChatThemeProto();
  const media = await prepareWallpaperImage(image);
  const upload = await encryptedStream(media, 'chat-wallpaper-image', { logger: sock.logger });
  let directPath;
  try {
    const uploaded = await sock.waUploadToServer(upload.encFilePath, {
      mediaType: 'chat-wallpaper-image',
      fileEncSha256B64: upload.fileEncSha256.toString('base64'),
    });
    directPath = uploaded?.directPath;
  } finally {
    await unlink(upload.encFilePath).catch(() => undefined);
  }
  if (!directPath) throw new Error('Wallpaper upload returned no directPath');
  return relayThemeSetting(sock, jid, {
    settingTimestampMs: Date.now(),
    customImage: {
      directPath,
      mediaKey: upload.mediaKey,
      fileEncSha256: upload.fileEncSha256,
      fileSha256: upload.fileSha256,
      dimLevel: 0,
    },
  });
}
