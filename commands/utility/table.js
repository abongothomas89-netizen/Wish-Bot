import { parseTableInput } from '../../lib/wolfFeatures.js';

export default {
  name: 'table',
  aliases: ['mdtable', 'wolftable'],
  description: 'Send a native WhatsApp table (wolfmd)',
  category: 'utility',
  usage: 'table Name,Score; Wish-Bot,10; Wish-Bot,8',
  async execute(sock, msg, args = [], PREFIX = '.') {
    const jid = msg.key.remoteJid;
    const send = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
    const raw = args.join(' ');
    const parsed = parseTableInput(raw);
    if (!parsed) {
      return send(`📊 *Native table*\nUsage: ${PREFIX}table Header1,Header2; row1a,row1b; row2a,row2b\nExample: ${PREFIX}table Name,Score; Wish-Bot,10; Wish-Bot,8`);
    }
    try {
      if (['0','false','off','no'].includes(String(process.env.WOLFMD || '').toLowerCase())) throw new Error('WOLFMD=0');
      const { sendTable } = await import('wolfmd');
      return await sendTable(sock, jid, {
        title: '📊 Wish-Bot Table', headers: parsed.headers, rows: parsed.rows, quoted: msg,
      });
    } catch {
      // Plain-text fallback if wolfmd/native tables unavailable
      const lines = [parsed.headers.join(' | '), ...parsed.rows.map((r) => r.join(' | '))];
      return send('📊\n' + lines.join('\n'));
    }
  },
};
