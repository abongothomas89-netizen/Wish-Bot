// Shared view-once retrieval core for .vv (same chat) and .vv2 (owner DM).
//
// Why the old commands failed:
// 1. Quoted context was read only from msg.message.extendedTextMessage, so a
//    command sent inside an ephemeral/disappearing or device-sent wrapper
//    found no quoted message at all.
// 2. The synthetic quoted key used contextInfo.remoteJid, which WhatsApp
//    only sets for cross-chat/status replies. For a normal same-chat reply it
//    is undefined, so sock.updateMediaMessage (re-upload of an expired
//    view-once URL) had no chat to ask and the download died.
// 3. downloadMediaMessage was given logger { level: 'silent' }. On the
//    re-upload path wolfsocket calls ctx.logger.info(...) — not a function on
//    that object — so the retry crashed and masked the real error.
// 4. Only one wrapper layer was unwrapped (ephemeral>viewOnceMessage), not
//    ephemeral>viewOnceMessageV2 / V2Extension / deviceSentMessage nesting.

const WRAPPER_KEYS = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'deviceSentMessage',
    'documentWithCaptionMessage',
    'editedMessage',
    'associatedChildMessage',
    'groupStatusMessage',
    'groupStatusMessageV2',
];

const MEDIA_TYPES = ['image', 'video', 'audio'];

// WhatsApp strips url/directPath/mediaKey from quotedMessage, so a reply
// alone often cannot be downloaded ("No valid media URL or directPath").
// Keep the ORIGINAL view-once messages the bot receives (full media fields)
// in a bounded in-memory registry, keyed chat|stanzaId. Memory only: never
// logged or persisted. .vv looks the original up by contextInfo.stanzaId.
const MAX_REGISTRY = 200;
const viewOnceRegistry = new Map();

// Deep-search ANY nested shape for media: plain imageMessage{viewOnce:true},
// viewOnceMessageV2 wrappers, ephemeral/deviceSent/senderKey nesting,
// associatedChildMessage, future-proof envelopes. Antiedit saved the live
// image as plain imageMessage while extractViewOnceMedia's single-path
// unwrap missed the actual nesting, so recording silently never happened.
export function deepFindMedia(content) {
    const seen = new Set(); const queue = [{node: content, vo: false}];
    let fallback = null;
    while (queue.length) {
        const {node, vo} = queue.shift();
        if (!node || typeof node !== 'object' || seen.has(node)) continue;
        seen.add(node);
        for (const type of MEDIA_TYPES) {
            const media = node[`${type}Message`];
            if (media && typeof media === 'object') {
                const info = { type, media, caption: media.caption || '', mimetype: media.mimetype || '', viewOnce: !!(vo || media.viewOnce) };
                if (info.viewOnce) return info;
                if (!fallback) fallback = info;
            }
        }
        for (const [k, v] of Object.entries(node)) {
            if (v && typeof v === 'object') queue.push({node: v, vo: vo || k.startsWith('viewOnce')});
        }
    }
    return fallback;
}

export function recordViewOnceMessage(msg) {
    try {
        if (!msg?.key?.id || !msg?.key?.remoteJid || !msg?.message) return false;
        const info = deepFindMedia(msg.message);
        if (!info) return false;
        // Record view-once always (even url-less: reupload/mediaKey may work),
        // and recent plain media too as fallback — bounded, memory only.
        const key = `${msg.key.remoteJid}|${msg.key.id}`;
        const entry = { msg, type: info.type, viewOnce: info.viewOnce, chatId: msg.key.remoteJid,
            ts: msg.messageTimestamp ? Number(msg.messageTimestamp.low ?? msg.messageTimestamp) * 1000 : Date.now(),
            recordedAt: Date.now() };
        const prev = viewOnceRegistry.get(key);
        if (prev?.buffer?.length) { entry.buffer = prev.buffer; entry.mimetype = prev.mimetype; entry.caption = prev.caption; }
        viewOnceRegistry.delete(key);
        viewOnceRegistry.set(key, entry);
        while (viewOnceRegistry.size > MAX_REGISTRY) viewOnceRegistry.delete(viewOnceRegistry.keys().next().value);
        if (info.viewOnce) console.log(`[VV] recorded type=${info.type} chat=${msg.key.remoteJid.endsWith('@g.us')?'group':'dm'} downloadable=${!!(info.media.url||info.media.directPath)} registry=${viewOnceRegistry.size}`);
        return true;
    } catch (e) { console.log(`[VV] record-failed reason=${e?.message||e}`); return false; }
}

export function lookupViewOnceRegistry(chatIds, stanzaId) {
    if (!stanzaId) return null;
    for (const chatId of chatIds || []) {
        const hit = viewOnceRegistry.get(`${chatId}|${stanzaId}`);
        if (hit) { console.log('[VV] lookup hit=registry-exact'); return hit.msg || hit; }
    }
    for (const entry of viewOnceRegistry.values()) {
        const msg = entry.msg || entry;
        if (msg?.key?.id === stanzaId) { console.log('[VV] lookup hit=registry-id-scan'); return msg; }
    }
    console.log(`[VV] lookup miss=registry registry=${viewOnceRegistry.size}`);
    return null;
}

export function _registrySize() { return viewOnceRegistry.size; }
export function _clearRegistry() { viewOnceRegistry.clear(); }

// Antiedit downloads media on arrival — record its buffer here so .vv can
// send it directly when the original has no url/directPath (downloadable=false).
export function recordViewOnceBuffer({ chatId, stanzaId, type, buffer, mimetype = '', caption = '' } = {}) {
    try {
        if (!buffer?.length || !type) return false;
        const key = chatId && stanzaId ? `${chatId}|${stanzaId}` : `buffer|${Date.now()}|${Math.random()}`;
        const prev = viewOnceRegistry.get(key) || {};
        const entry = { ...prev, type, viewOnce: true, chatId: chatId || prev.chatId || null,
            buffer: Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer),
            mimetype: mimetype || prev.mimetype || '', caption: caption || prev.caption || '',
            ts: prev.ts || Date.now(), recordedAt: Date.now(), bufferSource: 'antiedit' };
        viewOnceRegistry.delete(key); viewOnceRegistry.set(key, entry);
        while (viewOnceRegistry.size > MAX_REGISTRY) viewOnceRegistry.delete(viewOnceRegistry.keys().next().value);
        console.log(`[VV] recorded-buffer source=antiedit type=${type} sizeKB=${Math.round(entry.buffer.length/1024)} registry=${viewOnceRegistry.size}`);
        return true;
    } catch (e) { console.log(`[VV] record-buffer-failed reason=${e?.message||e}`); return false; }
}

function findBufferedMedia(contextInfo, chatId, type) {
    const stanzaId = contextInfo?.stanzaId;
    // 1) exact registry buffer (antiedit-recorded)
    for (const cid of [contextInfo?.remoteJid, chatId].filter(Boolean)) {
        const e = viewOnceRegistry.get(`${cid}|${stanzaId}`);
        if (e?.buffer?.length) return { buffer: e.buffer, type: e.type || type, mimetype: e.mimetype, caption: e.caption, source: 'registry-buffer-exact' };
    }
    if (stanzaId) for (const e of viewOnceRegistry.values())
        if (e?.buffer?.length && e.msg?.key?.id === stanzaId)
            return { buffer: e.buffer, type: e.type || type, mimetype: e.mimetype, caption: e.caption, source: 'registry-buffer-id-scan' };
    // 2) antiedit cache directly (exact stanza, else recent same-chat/type)
    try {
        const ae = globalThis.__foxyAntieditMedia?.(stanzaId, chatId, type);
        if (ae?.buffer?.length) return { buffer: ae.buffer, type: ae.type || type, mimetype: ae.mimetype, caption: ae.caption, source: `antiedit-${ae.match || 'recent'}` };
    } catch {}
    // 3) recent registry buffer in same chat/type (10m, stanza/LID mismatch)
    const recent = [...viewOnceRegistry.values()].reverse()
        .find(e => e?.buffer?.length && e.chatId === chatId && e.type === type && Date.now() - e.recordedAt < 10*60*1000);
    if (recent) return { buffer: recent.buffer, type: recent.type, mimetype: recent.mimetype, caption: recent.caption, source: 'registry-buffer-recent-chat' };
    return null;
}

export function hasDownloadableMedia(media) {
    return !!(media && (media.url || media.directPath));
}

// Find the original full message in registry / dispatcher store / sock.store.
export async function findOriginalMessage(sock, contextInfo, chatId, store) {
    const stanzaId = contextInfo?.stanzaId;
    if (!stanzaId) return null;
    const chatIds = [...new Set([contextInfo?.remoteJid, chatId].filter(Boolean))];
    const fromRegistry = lookupViewOnceRegistry(chatIds, stanzaId);
    if (fromRegistry) return fromRegistry;
    for (const st of [store, sock?.store]) {
        if (!st) continue;
        for (const cid of chatIds) {
            try {
                const hit = st.getMessage ? await st.getMessage(cid, stanzaId)
                    : st.loadMessage ? await st.loadMessage(cid, stanzaId) : null;
                if (hit?.message) return hit;
            } catch {}
        }
        // Raw Map scan (MessageStore.messages / antidelete-style caches),
        // covers LID vs phone chat-id mismatch.
        try {
            const maps = [st.messages, st.sentMessages].filter((m) => m instanceof Map);
            for (const map of maps) {
                for (const value of map.values()) {
                    if (value?.key?.id === stanzaId && value?.message) return value;
                }
            }
        } catch {}
    }
    return null;
}

// wolfsocket calls logger.info() on the re-upload path and may call
// logger.child() elsewhere — provide a real no-op logger, not {level}.
export const silentLogger = (() => {
    const logger = {
        level: 'silent',
        trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {},
        child() { return logger; },
    };
    return logger;
})();

// Unwrap every future-proof wrapper layer. Returns { content, wasViewOnce }
// where content is the innermost message content object.
export function unwrapMessageContent(content) {
    let wasViewOnce = false;
    let current = content;
    for (let i = 0; i < 8 && current && typeof current === 'object'; i++) {
        const wrapperKey = WRAPPER_KEYS.find((k) => current[k]?.message);
        if (!wrapperKey) break;
        if (wrapperKey.startsWith('viewOnce')) wasViewOnce = true;
        current = current[wrapperKey].message;
    }
    return { content: current || null, wasViewOnce };
}

// Find contextInfo anywhere in the (possibly wrapped) command message:
// extendedText, image/video/sticker captions, ephemeral/deviceSent nesting.
export function extractQuotedContext(msg) {
    const seen = new Set();
    const queue = [msg?.message];
    while (queue.length) {
        const node = queue.shift();
        if (!node || typeof node !== 'object' || seen.has(node)) continue;
        seen.add(node);
        if (node.contextInfo?.quotedMessage) return node.contextInfo;
        for (const value of Object.values(node)) {
            if (value && typeof value === 'object') queue.push(value);
        }
    }
    return null;
}

// Inspect quoted content. Returns { type, media, caption, mimetype } only
// when it really is view-once media; otherwise null.
export function extractViewOnceMedia(quotedContent) {
    if (!quotedContent) return null;
    const info = deepFindMedia(quotedContent);
    return info?.viewOnce ? info : null;
}

export function isViewOnceMedia(quotedContent) {
    return !!extractViewOnceMedia(quotedContent);
}

// Build the WAMessage handed to downloadMediaMessage. remoteJid MUST fall
// back to the current chat: contextInfo.remoteJid is only present for
// cross-chat/status quotes, and re-upload needs a real chat JID.
export function buildDownloadMessage(contextInfo, chatId) {
    return {
        key: {
            remoteJid: contextInfo?.remoteJid || chatId,
            id: contextInfo?.stanzaId || '',
            participant: contextInfo?.participant || undefined,
            fromMe: !!contextInfo?.fromMe,
        },
        message: contextInfo?.quotedMessage,
    };
}

export async function downloadViewOnce(sock, contextInfo, chatId, downloadFn, originalMessage) {
    // Prefer wolfsocket's purpose-built downloadViewOnceMessage (>=1.1.0):
    // it unwraps, validates view-once, and re-requests media with no URL.
    // Feature-detect so older installs keep the hand-rolled path below.
    let download = downloadFn;
    if (!download) {
        const ws = await import('wolfsocket');
        download = typeof ws.downloadViewOnceMessage === 'function'
            ? ws.downloadViewOnceMessage
            : ws.downloadMediaMessage;
    }
    const message = originalMessage?.message
        ? { key: { ...originalMessage.key, remoteJid: originalMessage.key?.remoteJid || contextInfo?.remoteJid || chatId }, message: originalMessage.message }
        : buildDownloadMessage(contextInfo, chatId);
    const buffer = await download(message, 'buffer', {}, {
        logger: silentLogger,
        reuploadRequest: sock?.updateMediaMessage
            ? (m) => sock.updateMediaMessage(m)
            : undefined,
    });
    if (!buffer || buffer.length === 0) {
        throw new Error('Download failed: empty buffer (media may have expired)');
    }
    return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
}

const DEFAULT_MIMETYPES = {
    image: 'image/jpeg',
    video: 'video/mp4',
    audio: 'audio/mpeg',
};

// Payload for resending as normal (non-view-once) media. Original caption is
// preserved; the retrieved-by line is appended (or used alone). Audio
// messages cannot carry a caption in WhatsApp, so none is set there.
export function buildSendPayload(type, buffer, mediaInfo, retrievedLine) {
    const mimetype = mediaInfo?.mimetype || DEFAULT_MIMETYPES[type];
    if (type === 'audio') {
        return { audio: buffer, mimetype, ptt: !!mediaInfo?.media?.ptt };
    }
    const parts = [mediaInfo?.caption, retrievedLine].filter(Boolean);
    const payload = { [type]: buffer, mimetype };
    if (parts.length) payload.caption = parts.join('\n\n');
    if (type === 'video' && mediaInfo?.media?.seconds) {
        payload.seconds = mediaInfo.media.seconds;
    }
    return payload;
}

// Full flow: quoted context -> validate -> download -> send to targetJid.
// Throws Error with a user-readable message on any failure; callers decide
// where the error is shown (.vv: same chat, .vv2: owner DM only).
export async function retrieveViewOnce(sock, msg, {
    targetJid,
    retrievedLine = '',
    maxSizeMB = 50,
    downloadFn,
    quoted = true,
    store,
} = {}) {
    const chatId = msg?.key?.remoteJid;
    const contextInfo = extractQuotedContext(msg);
    if (!contextInfo) {
        throw new Error('Reply to a view-once photo, video, or audio with this command.');
    }
    let mediaInfo = extractViewOnceMedia(contextInfo.quotedMessage);
    if (!mediaInfo) {
        // Quoted stub shape unrecognized: trust registry/antiedit by stanzaId.
        const orig = await findOriginalMessage(sock, contextInfo, chatId, store);
        const oi = orig ? deepFindMedia(orig.message) : null;
        if (oi) mediaInfo = oi;
    }
    if (!mediaInfo) {
        throw new Error('That is not a view-once message. Reply to a view-once photo, video, or audio.');
    }
    // Quoted stub usually has no url/directPath: recover the original.
    let originalMessage = null;
    if (!hasDownloadableMedia(mediaInfo.media)) {
        originalMessage = await findOriginalMessage(sock, contextInfo, chatId, store);
        const originalInfo = originalMessage ? deepFindMedia(originalMessage.message) : null;
        if (originalInfo) mediaInfo = { ...originalInfo, caption: originalInfo.caption || mediaInfo.caption };
    }
    const sendBuffer = async (buffer, source) => {
        const sizeMB = buffer.length / (1024 * 1024);
        if (sizeMB > maxSizeMB) throw new Error(`File too large: ${sizeMB.toFixed(2)}MB (max: ${maxSizeMB}MB)`);
        console.log(`[VV] send source=${source} type=${mediaInfo.type} sizeKB=${Math.round(buffer.length/1024)}`);
        const payload = buildSendPayload(mediaInfo.type, buffer, mediaInfo, retrievedLine);
        const sent = await sock.sendMessage(targetJid || chatId, payload,
            quoted && (targetJid || chatId) === chatId ? { quoted: msg } : {});
        return { type: mediaInfo.type, sizeMB, sentId: sent?.key?.id, source };
    };
    // downloadable=false / no URL: NEVER attempt download ("No valid media
    // URL") — antiedit/registry buffer FIRST (recent same-chat included).
    if (!hasDownloadableMedia(mediaInfo.media)) {
        console.log('[VV] downloadable=false using-buffer-first');
        const hit = findBufferedMedia(contextInfo, chatId, mediaInfo.type);
        if (hit) {
            mediaInfo = { ...mediaInfo, type: hit.type || mediaInfo.type,
                mimetype: hit.mimetype || mediaInfo.mimetype, caption: mediaInfo.caption || hit.caption || '' };
            console.log(`[VV] lookup hit=${hit.source}`);
            return sendBuffer(hit.buffer, hit.source);
        }
        console.log('[VV] lookup miss=all reason=downloadable-false-no-buffer');
        throw new Error('Original view-once media is not in bot memory. It must be received while the bot is online, then reply .vv to it. If the bot was offline/restarted since it was sent, it cannot be retrieved.');
    }
    try {
        const buffer = await downloadViewOnce(sock, contextInfo, chatId, downloadFn, originalMessage);
        return await sendBuffer(buffer, 'download');
    } catch (e) {
        const hit = findBufferedMedia(contextInfo, chatId, mediaInfo.type);
        if (hit) { console.log(`[VV] download-failed fallback hit=${hit.source} reason=${e?.message||e}`); return sendBuffer(hit.buffer, hit.source); }
        throw e;
    }
}
