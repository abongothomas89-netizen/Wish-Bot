import { getBotName } from '../../lib/botname.js';
import { extractQuotedContext, retrieveViewOnce } from '../../lib/viewOnce.js';

// .vv2 — stealth view-once retrieval: media goes to the owner's DM, nothing
// is posted in the original chat. Owner only.
//
// The old version never worked for most deploys: it read its 4th argument as
// `metadata`, but the dispatcher passes (sock, msg, args, PREFIX, extra), so
// metadata was the prefix string, jidManager fell back to a stub that read
// ./owner.json (absent when OWNER_NUMBER comes from env), isOwner returned
// false, and silent mode swallowed the command. It also had the shared
// quoted-key/logger bugs now fixed in lib/viewOnce.js, and shipped ~700
// lines of commented-out duplicate code plus an hourly cleanup interval.

function ownerDmJid(extra, msg) {
    const candidates = [
        extra?.OWNER_JID,
        extra?.OWNER_NUMBER ? `${String(extra.OWNER_NUMBER).replace(/\D/g, '')}@s.whatsapp.net` : null,
        msg?.key?.fromMe ? msg.key.remoteJid : null,
    ];
    for (const jid of candidates) {
        if (jid && jid.includes('@')) {
            const [user, server] = jid.split('@');
            return `${user.split(':')[0]}@${server}`;
        }
    }
    return null;
}

export default {
    name: 'vv2',
    aliases: ['vvstealth', 'stealthvv'],
    description: 'Stealth download view-once media to owner DM (no notifications in chat)',
    category: 'owner',
    ownerOnly: true,
    usage: 'Reply to a view-once message with .vv2',

    async execute(sock, msg, args, PREFIX, extra) {
        const chatId = msg.key.remoteJid;
        const isOwner = extra?.isOwner ? extra.isOwner() : !!msg.key.fromMe;
        if (!isOwner) return; // stealth: no reply in chat

        const ownerJid = ownerDmJid(extra, msg);
        const subCommand = args[0]?.toLowerCase();
        const hasQuote = !!extractQuotedContext(msg);

        if (!hasQuote || ['help', 'owner', 'whoami', 'debug'].includes(subCommand)) {
            // Informational replies go to owner DM too when used in a group,
            // so the command stays invisible there.
            const target = chatId.endsWith('@g.us') && ownerJid ? ownerJid : chatId;
            return sock.sendMessage(target, {
                text: `🔒 *Stealth View-Once (VV2)*\n\nReply to a view-once photo, video, or audio with *.vv2* and it is sent to your DM only. Nothing is posted in the original chat.`,
            }, target === chatId ? { quoted: msg } : {});
        }

        if (!ownerJid) {
            return sock.sendMessage(chatId, {
                text: '❌ *VV2:* owner number not configured (OWNER_NUMBER).',
            }, { quoted: msg });
        }

        try {
            await retrieveViewOnce(sock, msg, {
                targetJid: ownerJid,
                retrievedLine: `*Retrieved by ${getBotName()}* 🤖`,
                quoted: false,
                store: extra?.store,
            });
        } catch (error) {
            // Errors only to owner DM — original chat sees nothing.
            await sock.sendMessage(ownerJid, {
                text: `❌ *Stealth VV Failed*\n\n${error.message}\nChat: ${chatId}`,
            }).catch(() => {});
        }
    },
};
