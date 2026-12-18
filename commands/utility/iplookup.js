// commands/utility/iplookup.js — ipwho.is (free HTTPS, no key); public IPs only.
import net from 'node:net';
import { fetchJson, isPrivateIP, reply } from '../../lib/publicNet.js';
export default {
  name: 'iplookup', alias: ['ipl'], aliases: ['ipl'],
  description: '🌐 Lookup details of an IP address', category: 'utility', usage: 'iplookup <IP address>',
  async execute(sock, m, args, from) {
    const ip = String(args?.[0] || '').trim().replace(/^\[|\]$/g, '');
    if (!ip) return reply(sock, m, from, '🌐 *IP LOOKUP*\n\nUsage: iplookup <IP>\nExample: iplookup 8.8.8.8');
    if (!net.isIP(ip)) return reply(sock, m, from, `❌ "${ip}" is not a valid IP address.`);
    if (isPrivateIP(ip)) return reply(sock, m, from, '❌ Private/reserved IPs cannot be looked up.');
    try {
      const d = await fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}`, {}, 12000);
      if (!d || d.success === false || !d.country) return reply(sock, m, from, `❌ Could not find info for IP: ${ip}`);
      const lines = [
        `🌐 *IP Lookup: ${d.ip || ip}*`,
        `💻 Country: ${d.country}${d.country_code ? ` (${d.country_code})` : ''}`,
        d.region && `🏙 Region: ${d.region}`,
        d.city && `📍 City: ${d.city}`,
        d.connection?.isp && `📡 ISP: ${d.connection.isp}`,
        d.connection?.org && d.connection.org !== d.connection.isp && `🏢 Org: ${d.connection.org}`,
        d.connection?.asn && `🔢 ASN: AS${d.connection.asn}`,
        d.timezone?.id && `🕒 Timezone: ${d.timezone.id}`,
        d.postal && `✉️ Postal: ${d.postal}`,
      ].filter(Boolean);
      await reply(sock, m, from, lines.join('\n'));
    } catch (err) {
      console.error('[IPLOOKUP]', err?.message);
      await reply(sock, m, from, '❌ IP lookup is unavailable right now. Please try again later.');
    }
  },
};
