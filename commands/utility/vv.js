import * as db from '../../lib/database.js';
import { getBotName } from '../../lib/botname.js';
import { extractQuotedContext, retrieveViewOnce } from '../../lib/viewOnce.js';

// .vv — reply to a view-once message, bot resends it as normal media in the
// same chat. Download/unwrap logic lives in lib/viewOnce.js (shared with
// .vv2). Caption preference is read from the same key .setvvcaption writes
// ('vv_caption_prefs'); the old code read 'vv_preferences', so a caption set
// via .setvvcaption never applied.

function defaultCaption() {
    return `*Retrieved by ${getBotName()}* 🤖`;
}

async function loadCaptionPref(chatId) {
    try {
        for (const key of ['vv_caption_prefs', 'vv_preferences']) {
            const data = await db.getConfig(key, []);
            if (Array.isArray(data)) {
                const pref = data.find((p) => p.chatId === chatId);
                if (pref && typeof pref.customCaption === 'string') {
                    return pref.customCaption;
                }
            }
        }
    } catch {}
    return null;
}

async function saveCaptionPref(chatId, customCaption) {
    let prefs = [];
    try {
        const data = await db.getConfig('vv_caption_prefs', []);
        if (Array.isArray(data)) prefs = data;
    } catch {}
    const idx = prefs.findIndex((p) => p.chatId === chatId);
    if (idx >= 0) prefs[idx].customCaption = customCaption;
    else prefs.push({ chatId, customCaption });
    await db.setConfig('vv_caption_prefs', prefs);
}

const box = (title, lines) =>
    `┌─⧭⊷ ${title}\n${lines.map((l) => `├◆ ${l}`).join('\n')}\n└─⧭⊷ \n> *Powered by Wish-Bot*`;

export default {
    name: 'vv',
    aliases: ['viewonce', 'retrieve'],
    description: 'Download view-once media and show it in chat',
    category: 'utility',
    usage: 'Reply to a view-once message with .vv',

    async execute(sock, msg, args, PREFIX, extra) {
        const chatId = msg.key.remoteJid;
        const subCommand = args[0]?.toLowerCase();
        const hasQuote = !!extractQuotedContext(msg);

        if (!hasQuote || ['caption', 'clean', 'clear', 'help', 'settings', 'prefs', 'info'].includes(subCommand)) {
            if (subCommand === 'caption') {
                const action = args[1]?.toLowerCase();
                if (action === 'set') {
                    const newCaption = args.slice(2).join(' ');
                    if (!newCaption) {
                        return sock.sendMessage(chatId, {
                            text: box('❌ *VV CAPTION*', ['*.vv caption set <text>* — set custom caption', '*.vv caption set none* — disable caption']),
                        }, { quoted: msg });
                    }
                    await saveCaptionPref(chatId, newCaption === 'none' ? '' : newCaption);
                    return sock.sendMessage(chatId, {
                        text: box('✅ *CAPTION UPDATED*', [newCaption === 'none' ? 'Disabled' : `"${newCaption}"`]),
                    }, { quoted: msg });
                }
                if (action === 'default') {
                    await saveCaptionPref(chatId, defaultCaption());
                    return sock.sendMessage(chatId, {
                        text: box('✅ *CAPTION RESET*', [`"${defaultCaption()}"`]),
                    }, { quoted: msg });
                }
                const current = await loadCaptionPref(chatId);
                return sock.sendMessage(chatId, {
                    text: box('📝 *VV CAPTION*', [
                        `*Current:* ${current === null ? `"${defaultCaption()}" (default)` : current === '' ? 'Disabled' : `"${current}"`}`,
                        '*.vv caption set <text>*',
                        '*.vv caption default*',
                        '*.setvvcaption <text>* also works',
                    ]),
                }, { quoted: msg });
            }
            if (subCommand === 'clean' || subCommand === 'clear') {
                return sock.sendMessage(chatId, {
                    text: box('🗑️ *CACHE CLEARED*', ['Temp files are auto-cleaned']),
                }, { quoted: msg });
            }
            // No quote (or help/settings/info): show usage instead of failing silently.
            return sock.sendMessage(chatId, {
                text: box('📥 *VIEW-ONCE (VV)*', [
                    'Reply to view-once with *.vv*',
                    '*.vv caption* — Manage caption',
                    '*.vv2* — Stealth copy to owner DM (owner only)',
                ]),
            }, { quoted: msg });
        }

        try {
            const custom = await loadCaptionPref(chatId);
            await retrieveViewOnce(sock, msg, {
                targetJid: chatId,
                retrievedLine: custom === null ? defaultCaption() : custom,
                store: extra?.store,
            });
        } catch (error) {
            await sock.sendMessage(chatId, {
                text: box('❌ *VV FAILED*', [error.message]),
            }, { quoted: msg });
        }
    },
};
