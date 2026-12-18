// commands/ethical hacking/pinghost.js
// Local TCP "ping" (443, then 80): no third-party API/key. Public hosts only (SSRF guard).
import net from 'node:net';
import { assertPublicHost, reply } from '../../lib/publicNet.js';

function tcpProbe(address, family, port, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = net.connect({ host: address, port, family });
    const done = (ok, note) => { socket.destroy(); resolve({ ok, ms: Date.now() - started, port, note }); };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false, 'timeout'));
    socket.once('error', (e) => done(false, e.code || 'error'));
  });
}

export default {
  name: 'pinghost', alias: ['nping', 'hostping'], aliases: ['nping', 'hostping'],
  description: 'Ping a host to check availability and response times',
  category: 'ethical hacking', usage: 'pinghost <host>',
  async execute(sock, m, args, from) {
    const raw = String(args?.[0] || '').trim();
    if (!raw) return reply(sock, m, from, '🏓 *PING HOST*\n\nUsage: pinghost <host>\nExamples: pinghost example.com · pinghost 8.8.8.8');
    const target = raw.replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '');
    let records;
    try { records = await assertPublicHost(target); }
    catch (err) { return reply(sock, m, from, `❌ Cannot ping "${target}": ${err.message}. Private/local hosts are blocked.`); }
    const { address, family } = records[0];
    const probes = [];
    for (let i = 0; i < 3; i++) {
      let p = await tcpProbe(address, family, 443);
      if (!p.ok && p.note === 'ECONNREFUSED') p = await tcpProbe(address, family, 80);
      probes.push(p);
      if (i < 2) await new Promise((r) => setTimeout(r, 300));
    }
    const ok = probes.filter((p) => p.ok);
    const loss = Math.round(((probes.length - ok.length) / probes.length) * 100);
    const times = ok.map((p) => p.ms);
    const stats = ok.length
      ? `├◆ *Min/Avg/Max:* ${Math.min(...times)}/${Math.round(times.reduce((a, b) => a + b, 0) / times.length)}/${Math.max(...times)} ms\n`
      : '';
    const status = ok.length === probes.length ? '🟢 Online' : ok.length ? '🟡 Partial' : '🔴 No TCP response (host may block ports 443/80)';
    await reply(sock, m, from,
      `┌─⧭⊷ 🏓 *PING HOST RESULTS*\n│\n├◆ *Target:* ${target}\n├◆ *Resolved:* ${address}\n├◆ *Status:* ${status}\n${stats}├◆ *Packet Loss:* ${loss}% (${ok.length}/${probes.length} TCP probes${ok[0] ? `, port ${ok[0].port}` : ''})\n└─⧭⊷\n> *Powered by Wish-Bot*`);
  },
};
