import fs from "fs";
import path from "path";
import axios from "axios";
import { isSudoNumber } from '../../lib/sudo-store.js';

export default {
  name: "getpp",
  alias: ["getprofilepic", "wolfgetpp"],
  desc: "Fetch someone's profile picture 🤖",
  category: "utility",
  usage: ".getpp [@user | reply to message]",

  async execute(sock, m) {
    try {
      const chatId = m.key.remoteJid;

      const isGroup = chatId.endsWith("@g.us");
      const isOwner = m.key.fromMe;

      // Only enforce owner check in DMs — sudo users are also allowed
      if (!isGroup && !isOwner) {
        const senderNum = (m.key.participant || chatId).split('@')[0].split(':')[0];
        if (!isSudoNumber(senderNum)) {
          await sock.sendMessage(chatId, {
            text: "⚠️ Only Wish-Bot (Owner) or sudo users can use this command in DMs.",
          }, { quoted: m });
          return;
        }
      }

      // Identify target user
      const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
      const quoted = m.message?.extendedTextMessage?.contextInfo?.participant;
      const target = mentioned || quoted;

      if (!target) {
        await sock.sendMessage(chatId, {
          text: "⚠️ You must *mention* someone or *reply to* their message to fetch their profile picture. 🐾",
        }, { quoted: m });
        return;
      }

      // Fetch profile picture
      let ppUrl;
      try {
        ppUrl = await sock.profilePictureUrl(target, "image");
      } catch {
        // No profile picture available — send text notice instead of broken image
        await sock.sendMessage(chatId, {
          text: `🤖 *@${target.split("@")[0]}* doesn't have a profile picture or it's hidden. 🐾`,
          mentions: [target],
        }, { quoted: m });
        return;
      }

      // Download image temporarily
      const filePath = path.join('/tmp', `foxybot_getpp_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);

      try {
        const response = await axios.get(ppUrl, { responseType: "arraybuffer" });
        fs.writeFileSync(filePath, Buffer.from(response.data));

        // Send profile picture as a reply using standard Baileys quoting
        await sock.sendMessage(chatId, {
          image: { url: filePath },
          caption: `🤖 *Target:* @${target.split("@")[0]}\n📸 Profile picture retrieved successfully!`,
          mentions: [target],
        }, { quoted: m });
      } finally {
        try { fs.unlinkSync(filePath); } catch {}
      }

    } catch (error) {
      console.error("🤖 Error in getpp command:", error);
      await sock.sendMessage(m.key.remoteJid, {
        text: `❌ Failed to retrieve profile picture!\n\n⚙️ Error: ${error.message}`,
      }, { quoted: m });
    }
  },
};
