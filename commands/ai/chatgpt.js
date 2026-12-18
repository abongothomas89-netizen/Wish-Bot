import { callAI } from '../../lib/aiHelper.js';

// One callAI = the full provider chain in lib/aiHelper.js (Kilo free
// models first). The old version looped gpt->gemini->deepseek, running
// the whole chain 3x and landing on the weak mlvoca fallback 3x.
export async function callAIWithFallback(query) {
    const reply = await callAI('gpt', query, globalThis._apiOverrides?.['gpt']);
    if (reply && String(reply).trim()) return String(reply).trim();
    throw new Error('All AI endpoints returned empty responses');
}

export default {
    name: 'chatgpt',
    description: 'ChatGPT via Wish-Bot API',
    category: 'ai',
    alias: ['gpt4', 'openai'],
    aliases: ['gpt4', 'openai'],
    usage: 'chatgpt [question]',

    async execute(sock, m, args = [], PREFIX = '.') {
        const jid = m.key.remoteJid;
        const query = args.length ? args.join(' ') : (m.quoted?.text || '');

        if (!query.trim()) {
            return sock.sendMessage(jid, {
                text: `┌─⧭⊷ 🤖 *CHATGPT AI*\n├◆ *${PREFIX}chatgpt <question>*\n│  └⊷ ChatGPT via Wish-Bot API\n└─⧭⊷\n> *Powered by Wish-Bot*`
            }, { quoted: m });
        }

        try {
            await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });
            let reply = await callAIWithFallback(query);
            if (reply.length > 4000) reply = reply.substring(0, 4000) + '\n\n_...(truncated)_';
            await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });
            await sock.sendMessage(jid, {
                text: `🤖 *CHATGPT AI*\n\n${reply}\n\n> *Powered by Wish-Bot*`
            }, { quoted: m });
        } catch (err) {
            console.error('[chatgpt]', err.message);
            await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
            await sock.sendMessage(jid, {
                text: '❌ *ChatGPT is unavailable right now.*\n\nPlease try again in a few minutes.'
            }, { quoted: m });
        }
    }
};
