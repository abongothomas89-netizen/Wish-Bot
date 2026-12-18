import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "dance",
  alias: ["dancing", "boogie", "groove"],
  desc: "Animated dance reaction GIF",
  category: "Anime",
  usage: ".dance @user or .dance",
  async execute(sock, m) {
    return sendAnime(sock, m, "dance", ({ sender, target, tag }) => `💃 *DANCE* 🕺\n${tag(sender)} is dancing! 🤖🎶`);
  },
};
