import fetch from "node-fetch";
import { getBotName } from '../../lib/botname.js';
import { getOwnerName } from '../../lib/menuHelper.js';

export default {
    name: "videogen",
    alias: ["video", "vgen"],
    desc: "Generate or fetch short videos from keywords",
    category: "Fun",
    usage: ".videogen <keyword>",

    async execute(sock, m) {
        const jid = m.key.remoteJid;
        const args = m.message?.conversation?.split(" ").slice(1) || [];

        if (!args.length) {
            return sock.sendMessage(jid, { text: `┌─⧭⊷ 🎬 *VIDEO GENERATOR*\n│\n├◆ *.videogen <keyword>*\n│  └⊷ Generate or fetch short videos\n│\n├◆ *Example:*\n│  └⊷ .videogen Wish-Bot anime\n│\n└─⧭⊷ \n> *Powered by Wish-Bot*` }, { quoted: m });
        }

        const query = args.join(" ");

        try {
            const pexelsApiKey = (process.env.PEXELS_API_KEY || '').trim();
            if (!pexelsApiKey) {
                return sock.sendMessage(jid, { text: 'Set PEXELS_API_KEY to enable video search.' }, { quoted: m });
            }

            // Fetch videos from Pexels
            const res = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=3`, {
                headers: { Authorization: pexelsApiKey }
            });

            const data = await res.json();

            if (!data.videos || !data.videos.length) {
                return sock.sendMessage(jid, { text: `❌ No videos found for "${query}"` }, { quoted: m });
            }

            // Pick a random video from results
            const video = data.videos[Math.floor(Math.random() * data.videos.length)];

            // Send video to WhatsApp
            await sock.sendMessage(jid, {
                video: { url: video.video_files[0].link },
                caption: `🎬 Video result for: "${query}"\n🤖 ${getBotName()} Video`
            }, { quoted: m });

        } catch (err) {
            console.error("VideoGen error:", err);
            await sock.sendMessage(jid, { text: "⚠️ Failed to fetch video." }, { quoted: m });
        }
    }
};
