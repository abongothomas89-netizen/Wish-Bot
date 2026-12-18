import { downloadContentFromMessage, generateWAMessageContent, generateWAMessageFromContent } from 'wolfsocket';
import crypto from 'crypto';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { detectAudioFormat } from '../../lib/audioMessage.js';
import { isGroupAdmin } from '../../lib/wolfFeatures.js';

// WhatsApp (group) status audio is a voice note: OGG/Opus, ptt:true.
// Posting MP3/M4A bytes (or mislabelling them audio/ogg; codecs=opus)
// makes WhatsApp show "this audio isn't available / something is wrong
// with the audio file". The old code imported fluent-ffmpeg, which is
// NOT in package.json, and silently fell back to the original bytes.
// Convert for real with ffmpeg-static (optional dep) or system ffmpeg,
// and fail honestly instead of posting a broken status.
let _ffmpegPath;
async function findFfmpeg() {
    if (_ffmpegPath !== undefined) return _ffmpegPath;
    try {
        const mod = await import('ffmpeg-static');
        const p = mod.default || mod;
        if (p && fs.existsSync(p)) return (_ffmpegPath = p);
    } catch {}
    // Deep-extract loader layout: walk up looking for node_modules.
    let dir = process.cwd();
    for (let i = 0; i < 40; i++) {
        const cand = path.join(dir, 'node_modules', 'ffmpeg-static', 'ffmpeg');
        if (fs.existsSync(cand)) return (_ffmpegPath = cand);
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    return (_ffmpegPath = 'ffmpeg'); // system ffmpeg on PATH
}

function runFfmpeg(bin, args, input) {
    return new Promise((resolve, reject) => {
        const proc = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
        const out = [], err = [];
        const timer = setTimeout(() => { proc.kill('SIGKILL'); reject(new Error('ffmpeg timed out')); }, 120000);
        proc.stdout.on('data', c => out.push(c));
        proc.stderr.on('data', c => err.push(c));
        proc.on('error', e => { clearTimeout(timer); reject(e); });
        proc.on('close', code => {
            clearTimeout(timer);
            if (code === 0 && out.length) resolve(Buffer.concat(out));
            else reject(new Error(`ffmpeg exit ${code}: ${Buffer.concat(err).toString().slice(-300)}`));
        });
        proc.stdin.on('error', () => {});
        proc.stdin.end(input);
    });
}

function isOggOpus(buf) {
    return detectAudioFormat(buf)?.ext === 'ogg' && buf.includes(Buffer.from('OpusHead'));
}

async function waveformOf(bin, input) {
    try {
        const pcm = await runFfmpeg(bin,
            ['-v', 'error', '-i', 'pipe:0', '-t', '60', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'], input);
        const samples = Math.floor(pcm.length / 2);
        if (!samples) return undefined;
        const buckets = 64, wave = Buffer.alloc(buckets);
        for (let b = 0; b < buckets; b++) {
            const start = Math.floor(b * samples / buckets), end = Math.max(start + 1, Math.floor((b + 1) * samples / buckets));
            let peak = 0;
            for (let i = start; i < end && i < samples; i++) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i * 2)));
            wave[b] = Math.min(100, Math.round(peak / 32768 * 100));
        }
        return wave;
    } catch { return undefined; }
}

// Returns a truthful voice-note payload for status, or throws.
async function buildStatusAudio(buffer, quotedAudio = {}) {
    if (!buffer?.length) throw new Error('Audio file is empty.');
    const bin = await findFfmpeg();
    let audio = buffer;
    if (!isOggOpus(buffer)) {
        audio = await runFfmpeg(bin, [
            '-v', 'error', '-i', 'pipe:0', '-t', '60', '-vn',
            '-c:a', 'libopus', '-b:a', '48k', '-ac', '1', '-ar', '48000',
            '-f', 'ogg', 'pipe:1'
        ], buffer);
        if (!isOggOpus(audio)) throw new Error('Audio conversion did not produce OGG/Opus.');
    }
    const payload = { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true };
    const secs = Number(quotedAudio.seconds) || 0;
    if (secs > 0) payload.seconds = Math.min(60, Math.round(secs));
    const wave = await waveformOf(bin, audio);
    if (wave) payload.waveform = wave;
    return payload;
}

async function downloadToBuffer(message, type) {
    const stream = await downloadContentFromMessage(message, type);
    let buffer = Buffer.from([]);
    for await (const chunk of stream) {
        buffer = Buffer.concat([buffer, chunk]);
    }
    return buffer;
}

async function buildPayloadFromQuoted(quotedMessage) {
    if (quotedMessage.videoMessage) {
        const buffer = await downloadToBuffer(quotedMessage.videoMessage, 'video');
        return {
            video: buffer,
            caption: quotedMessage.videoMessage.caption || '',
            gifPlayback: quotedMessage.videoMessage.gifPlayback || false,
            mimetype: quotedMessage.videoMessage.mimetype || 'video/mp4'
        };
    }
    if (quotedMessage.imageMessage) {
        const buffer = await downloadToBuffer(quotedMessage.imageMessage, 'image');
        return {
            image: buffer,
            caption: quotedMessage.imageMessage.caption || ''
        };
    }
    if (quotedMessage.audioMessage) {
        const buffer = await downloadToBuffer(quotedMessage.audioMessage, 'audio');
        // Status audio must be a voice note (OGG/Opus, ptt:true) whether
        // the quoted audio was a voice note or a song file.
        return buildStatusAudio(buffer, quotedMessage.audioMessage);
    }
    if (quotedMessage.stickerMessage) {
        const buffer = await downloadToBuffer(quotedMessage.stickerMessage, 'sticker');
        return { sticker: buffer, mimetype: quotedMessage.stickerMessage.mimetype || 'image/webp' };
    }
    if (quotedMessage.conversation || quotedMessage.extendedTextMessage?.text) {
        const textContent = quotedMessage.conversation || quotedMessage.extendedTextMessage?.text || '';
        return { text: textContent };
    }
    return null;
}

function detectMediaType(quotedMessage) {
    if (!quotedMessage) return 'Text';
    if (quotedMessage.videoMessage) return 'Video';
    if (quotedMessage.imageMessage) return 'Image';
    if (quotedMessage.audioMessage) return 'Audio';
    if (quotedMessage.stickerMessage) return 'Sticker';
    return 'Text';
}

async function sendGroupStatus(conn, jid, content) {
    const inside = await generateWAMessageContent(content, { upload: conn.waUploadToServer });
    const messageSecret = crypto.randomBytes(32);
    const m = generateWAMessageFromContent(jid, {
        messageContextInfo: { messageSecret },
        groupStatusMessageV2: { message: { ...inside, messageContextInfo: { messageSecret } } }
    }, {});
    await conn.relayMessage(jid, m.message, { messageId: m.key.id });
    return m;
}

const COMMAND_RE = /^\S{0,3}?(togroupstatus|togstatus|groupstatus|tosgroup|gstatus|swgc|gs)\b\s*/i;

function stripCommand(messageText, PREFIX = '') {
    let t = String(messageText || '').trim();
    if (PREFIX && t.startsWith(PREFIX)) t = t.slice(PREFIX.length).trimStart();
    // Strip "<prefix><command>" even when PREFIX was not passed through
    // exactly (e.g. "6gstatus ...", ".togstatus ..."), and repeat in case
    // the dispatcher left the command name inside args as well.
    for (let i = 0; i < 3 && COMMAND_RE.test(t); i++) {
        t = t.replace(COMMAND_RE, '').trim();
        if (PREFIX && t.startsWith(PREFIX)) t = t.slice(PREFIX.length).trimStart();
    }
    return t;
}

// --- Remote target: <prefix>togstatus <group invite link> [text] ---
// Owner-only: posting (and possibly joining) another group from anywhere
// is a spam/abuse surface, so non-owners keep the normal in-group mode.
// The invite link/code is never echoed in replies or logs.
const INVITE_RE = /^(?:https?:\/\/)?(?:chat\.whatsapp\.com|whatsapp\.com\/invite)\/([A-Za-z0-9_-]{10,})\/?(?:\?\S*)?$/i;

function parseGroupInvite(textAfterCommand) {
    const t = stripCommand(String(textAfterCommand || '').trim());
    const first = t.split(/\s+/)[0] || '';
    const m = first.match(INVITE_RE);
    if (!m) return null;
    // rest is ONLY the text after the link — never the command or link.
    return { code: m[1], rest: t.slice(first.length).trim() };
}

// Last line of defence: a posted status must never start with the
// command in any form — "<prefix>togstatus", "gstatus", "<command>
// <invite link>" — or with the invite link itself, with or without
// a link. Strip all of those from the posted text/caption.
function cleanPostedText(text, PREFIX = '') {
    let t = stripCommand(String(text || '').trim(), PREFIX);
    const invite = parseGroupInvite(t);
    if (invite) t = invite.rest;
    return stripCommand(t, PREFIX);
}

function isOwnerStrict(extra, m) {
    if (m?.key?.fromMe) return true;
    try {
        const v = typeof extra?.isOwner === 'function' ? extra.isOwner() : extra?.isOwner;
        return !!v;
    } catch { return false; }
}

function sanitizeError(error, code) {
    let msg = String(error?.message || error || 'unknown error');
    if (code) msg = msg.split(code).join('[link]');
    return msg.replace(/(?:chat\.whatsapp\.com|whatsapp\.com\/invite)\/\S+/gi, '[link]').slice(0, 200);
}

// Resolve an invite code to a group JID, joining first if the bot is not
// a member yet. Returns { jid, subject, joined } or throws a clean error.
async function resolveTargetGroup(sock, code) {
    if (typeof sock.groupGetInviteInfo !== 'function') {
        throw new Error('Group invite lookup is not available on this socket.');
    }
    let info;
    try {
        info = await sock.groupGetInviteInfo(code);
    } catch {
        throw new Error('That group link is invalid or expired.');
    }
    const jid = info?.id;
    if (!jid || !String(jid).endsWith('@g.us')) {
        throw new Error('That group link is invalid or expired.');
    }
    const subject = info.subject || '';

    let member = false;
    try {
        if (typeof sock.groupFetchAllParticipating === 'function') {
            const all = await sock.groupFetchAllParticipating();
            member = !!(all && all[jid]);
        }
    } catch {}
    if (!member) {
        // groupMetadata only succeeds for members; use it as a second check
        // before joining so we never re-join a group we are already in.
        try {
            const meta = await sock.groupMetadata(jid);
            const me = String(sock.user?.id || '').split('@')[0].split(':')[0];
            member = !!me && (meta?.participants || []).some((p) =>
                [p.id, p.lid, p.phoneNumber].filter(Boolean)
                    .some((id) => String(id).split('@')[0].split(':')[0] === me));
        } catch {}
    }
    if (member) return { jid, subject, joined: false };

    if (typeof sock.groupAcceptInvite !== 'function') {
        throw new Error('Bot is not in that group and cannot join it.');
    }
    let joinedJid;
    try {
        joinedJid = await sock.groupAcceptInvite(code);
    } catch (e) {
        const detail = sanitizeError(e, code);
        throw new Error(`Could not join that group (it may need admin approval): ${detail}`);
    }
    if (!joinedJid) {
        throw new Error('Could not join that group — join may be waiting for admin approval.');
    }
    return { jid: joinedJid, subject, joined: true };
}

export default {
    name: 'togstatus',
    aliases: ['swgc', 'groupstatus', 'tosgroup', 'gs', 'gstatus', 'togroupstatus'],
    description: 'Send group status updates (text, images, videos, audio, stickers). Owner: togstatus <group link> [text] posts to that group from anywhere',
    category: 'group',
    adminOnly: false,

    async execute(sock, m, args, PREFIX, extra = {}) {
        let inviteCode = null;
        try {
            const jid = m.key.remoteJid;

            const messageText = m.message?.conversation || m.message?.extendedTextMessage?.text || '';
            const quotedMessage = m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            // Prefer the raw message text (ground truth) and strip
            // "<prefix><command>" from it; dispatcher args can still
            // contain the command name, which then leaked into the
            // posted status text in front of the caption.
            const fromMessage = stripCommand(messageText, PREFIX);
            const fromArgs = stripCommand(Array.isArray(args) ? args.join(' ') : '', PREFIX);
            let textAfterCommand = (fromMessage || fromArgs).trim();

            // Remote mode: first token is a group invite link. Works from
            // anywhere (DM or another group), owner only. No link = the
            // normal in-group behaviour below, unchanged.
            const invite = parseGroupInvite(textAfterCommand);
            let target = null;
            if (invite) {
                inviteCode = invite.code;
                if (!isOwnerStrict(extra, m)) {
                    return sock.sendMessage(jid, {
                        text: '❌ Posting to another group via link is owner only.'
                    }, { quoted: m });
                }
                textAfterCommand = invite.rest;
                if (!quotedMessage && !textAfterCommand) {
                    return sock.sendMessage(jid, {
                        text: `❌ Add text after the link, or reply to media:\n*${PREFIX}togstatus <group link> Your text*`
                    }, { quoted: m });
                }
                await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });
                target = await resolveTargetGroup(sock, invite.code);
            } else if (!jid.endsWith('@g.us')) {
                return sock.sendMessage(jid, {
                    text: '❌ This command only works in groups! Owner can post anywhere with:\n' +
                        `*${PREFIX}togstatus <group link> Your text*`
                }, { quoted: m });
            }
            const targetJid = target?.jid || jid;

            if (!quotedMessage && !textAfterCommand) {
                return sock.sendMessage(jid, {
                    text: `┌─⧭⊷ 💡 *GROUP STATUS*\n│\n├◆ *${PREFIX}togstatus* (reply)\n│  └⊷ Reply to media/text\n├◆ *${PREFIX}togstatus Your text here*\n│  └⊷ Post text status\n├◆ *${PREFIX}togstatus <group link> Your text*\n│  └⊷ Post to that group (owner, from anywhere)\n└─⧭⊷ \n> *Powered by Wish-Bot*`
                }, { quoted: m });
            }

            let payload = null;
            let mediaType = 'Text';

            if (quotedMessage) {
                mediaType = detectMediaType(quotedMessage);
                payload = await buildPayloadFromQuoted(quotedMessage);

                if (payload && (payload.video || payload.image) && textAfterCommand) {
                    payload.caption = textAfterCommand;
                }
                if (payload?.text && textAfterCommand) payload.text = textAfterCommand;
            }
            else if (textAfterCommand) {
                mediaType = 'Text';
                payload = { text: textAfterCommand };
            }
            else {
                return sock.sendMessage(jid, {
                    text: `┌─⧭⊷ 💡 *GROUP STATUS*\n│\n├◆ *${PREFIX}togstatus Your text*\n│  └⊷ Text or reply media\n└─⧭⊷ \n> *Powered by Wish-Bot*`
                }, { quoted: m });
            }

            if (!payload) {
                return sock.sendMessage(jid, {
                    text: '❌ Could not process the message.'
                }, { quoted: m });
            }

            if (payload.text) payload.text = cleanPostedText(payload.text, PREFIX);
            if (payload.caption) payload.caption = cleanPostedText(payload.caption, PREFIX);

            await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });

            if (!target
                && String(process.env.GSTATUS_ADMIN_ONLY || '').toLowerCase() === 'true'
                && !(await isGroupAdmin(sock, jid, m, extra))) {
                return sock.sendMessage(jid, { text: '❌ Admins/owner only (GSTATUS_ADMIN_ONLY).' }, { quoted: m });
            }
            // Prefer wolfsocket native group status; hand-rolled fallback.
            if (typeof sock.sendGroupStatus === 'function') {
                try { await sock.sendGroupStatus(targetJid, payload); }
                catch { await sendGroupStatus(sock, targetJid, payload); }
            } else {
                await sendGroupStatus(sock, targetJid, payload);
            }

            await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });

            let successMsg = `✅ ${mediaType} group status posted!\n`;
            if (target) {
                successMsg += `🎯 Group: ${target.subject || 'target group'}${target.joined ? ' (bot joined it first)' : ''}\n`;
            }
            if (payload.caption) successMsg += `📝 Caption: "${payload.caption.substring(0, 80)}"\n`;
            if (payload.text) successMsg += `📄 "${payload.text.substring(0, 80)}"\n`;
            successMsg += `\n👥 Visible to all group members`;

            await sock.sendMessage(jid, { text: successMsg }, { quoted: m });

        } catch (error) {
            console.error('[TogStatus] Error:', sanitizeError(error, inviteCode));
            try {
                await sock.sendMessage(m.key.remoteJid, {
                    text: `❌ Failed: ${sanitizeError(error, inviteCode)}`
                }, { quoted: m });
            } catch {}
        }
    }
};
