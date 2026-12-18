import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "kill",
  alias: ["murder", "destroy", "eliminate", "assassinate"],
  desc: "Playful anime kill reaction (SFW)",
  category: "Anime",
  usage: ".kill @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "kill", ({ sender, target, tag }) => `💀 *KILL* 💀\n${tag(target)} got taken out by ${tag(sender)}! 🤖`);
  },
};
