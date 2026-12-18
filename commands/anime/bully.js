import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "bully",
  alias: ["tease"],
  desc: "Bully / tease someone with an anime reaction",
  category: "Anime",
  usage: ".bully @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "bully", ({ sender, target, tag }) => `😈 *BULLY MODE* 😈\n${tag(target)} is being teased! 🤖`);
  },
};
