import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "pat",
  alias: ["headpat"],
  desc: "Anime pat / headpat reaction",
  category: "Anime",
  usage: ".pat @user",
  async execute(sock, m) {
    return sendAnime(sock, m, "pat", ({ sender, target, tag }) => `😊 *HEADPAT* 😊\n${tag(target)} got a cute pat 🤖💛`);
  },
};
