import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "wink",
  alias: ["winking", "flirt", "sly", "mischievous"],
  desc: "Anime wink reaction - playful or flirtatious",
  category: "Anime",
  usage: ".wink @user or .wink",
  async execute(sock, m) {
    return sendAnime(sock, m, "wink", ({ sender, target, tag }) => `😉 *WINK* 😉\n${tag(sender)} winked at ${tag(target)}! 🤖`);
  },
};
