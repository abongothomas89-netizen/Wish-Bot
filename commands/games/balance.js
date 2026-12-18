import supabase from '../../lib/database.js';
function coinData(userId) {
  try {
    const data = supabase.getConfigSync('game_coinflip_data', null);
    const parsed = typeof data === 'string' ? JSON.parse(data) : data;
    if (Array.isArray(parsed?.userBalances)) {
      const hit = parsed.userBalances.find(([id]) => id === userId);
      return hit ? hit[1] : null;
    }
    const users = parsed?.users || parsed?.balances || parsed || {};
    return users[userId] || null;
  } catch { return null; }
}
export { coinData };
export default {
  name: 'balance', aliases: ['bal', 'coins', 'wallet'], category: 'games',
  description: 'Check your coin balance', usage: 'balance',
  async execute(sock, m, args, PREFIX) {
    const userId = m.key.participant || m.key.remoteJid;
    const d = coinData(userId);
    const bal = d?.balance ?? 1000;
    return sock.sendMessage(m.key.remoteJid, {
      text: `💰 *BALANCE*\n\n👤 ${m.pushName || 'Player'}\n🪙 Coins: *${bal}*\n\n💡 Play: *${PREFIX}coinflip heads 100* · Daily: *${PREFIX}coinflip daily*`
    }, { quoted: m });
  }
};
