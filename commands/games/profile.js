import { coinData } from './balance.js';
export default {
  name: 'profile', aliases: ['myprofile', 'me'], category: 'games',
  description: 'Your Wish-Bot Bot profile', usage: 'profile',
  async execute(sock, m, args, PREFIX) {
    const userId = m.key.participant || m.key.remoteJid;
    const d = coinData(userId) || {};
    const flips = d.totalFlips || 0;
    const winRate = flips ? ((d.wins || 0) / flips * 100).toFixed(1) : '0.0';
    return sock.sendMessage(m.key.remoteJid, {
      text: `🤖 *PROFILE*\n\n👤 Name: *${m.pushName || d.name || 'Player'}*\n🪙 Balance: *${d.balance ?? 1000} coins*\n🏆 Wins: ${d.wins || 0} · 💔 Losses: ${d.losses || 0}\n🎯 Win rate: ${winRate}% (${flips} flips)\n🔥 Best streak: ${d.longestStreak || 0}\n\n💡 *${PREFIX}balance* · *${PREFIX}coinflip stats*`
    }, { quoted: m });
  }
};
