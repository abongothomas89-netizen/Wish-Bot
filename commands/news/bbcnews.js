import axios from "axios";
import { getOwnerName } from '../../lib/menuHelper.js';
import { sendArticleCardSafe } from '../../lib/wolfFeatures.js';

export default {
    name: "bbcnews",
    alias: ["bbc", "bbcheadlines"],
    description: "Get the latest top stories from BBC News",
    category: "news",

    async execute(sock, msg, args) {
        const chatId = msg.key.remoteJid;
        await sock.sendMessage(chatId, { react: { text: '🔍', key: msg.key } });

        try {
            const { data } = await axios.get("https://www.apiskeith.top/news/bbc", { timeout: 12000 });

            if (!data.status || !data.result) {
                await sock.sendMessage(chatId, { react: { text: '❌', key: msg.key } });
                return sock.sendMessage(chatId, { text: "❌ Could not fetch BBC news. Try again later." }, { quoted: msg });
            }

            const stories = (data.result.topStories || []).filter(s => s.title);

            if (!stories.length) {
                return sock.sendMessage(chatId, { text: "❌ No stories found right now." }, { quoted: msg });
            }

            const limit = Math.min(stories.length, 7);
            let text = `┌─⧭⊷ 📰 *BBC NEWS*\n\n└─⧭⊷`;
            text    += `│ 🌐 bbc.com/news\n`;
            text    += `│ 🕒 ${new Date().toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}\n│\n`;

            for (let i = 0; i < limit; i++) {
                const s = stories[i];
                text += `├◆ *${i + 1}. ${s.title.trim()}*\n`;
                if (s.description) text += `│   ${s.description.substring(0, 110)}${s.description.length > 110 ? '…' : ''}\n`;
                if (s.isLive)      text += `│   🔴 LIVE\n`;
                text += `│   🔗 ${s.url}\n│\n`;
            }

            text += `> *Powered by Wish-Bot*`;

            await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } });
            const top = stories[0];
            if (top?.url) {
                await sendArticleCardSafe(sock, chatId, {
                    title: top.title.trim(), url: top.url,
                    text: '📰 BBC News — top story', body: (top.description || '').substring(0, 200),
                    thumbnailUrl: top.image || top.thumbnail || undefined,
                    renderLargerThumbnail: true,
                }, `📰 *${top.title.trim()}*\n${top.url}`, msg);
            }
            await sock.sendMessage(chatId, { text }, { quoted: msg });

        } catch (err) {
            await sock.sendMessage(chatId, { react: { text: '❌', key: msg.key } });
            await sock.sendMessage(chatId, { text: `❌ Error: ${err.message}` }, { quoted: msg });
        }
    }
};
