// commands/utility/covid.js — disease.sh (free, no key), validated, honest staleness.
import { fetchJson, reply } from '../../lib/publicNet.js';
const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString('en-US') : 'N/A');
export default {
  name: 'covid', alias: ['covid19', 'corona'], aliases: ['covid19', 'corona'],
  description: '🦠 Get COVID-19 stats for any country', category: 'utility', usage: 'covid <country name>',
  async execute(sock, m, args, from) {
    const country = (args || []).join(' ').trim();
    if (!country) return reply(sock, m, from, '🦠 *COVID-19 STATS*\n\nUsage: covid <country>\nExample: covid Kenya');
    try {
      const data = await fetchJson(`https://disease.sh/v3/covid-19/countries/${encodeURIComponent(country)}?strict=true`, {}, 12000);
      if (!data || data.message || !data.country || !Number.isFinite(data.cases)) {
        return reply(sock, m, from, `❌ Could not find COVID-19 stats for "${country}". Check the country name and try again.`);
      }
      const updated = Number.isFinite(data.updated) ? new Date(data.updated) : null;
      const stale = updated && Date.now() - updated.getTime() > 30 * 24 * 3600 * 1000;
      const when = updated ? updated.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }) + ' EAT' : 'unknown';
      await reply(sock, m, from,
        `🦠 *COVID-19 Stats — ${data.country}*\n🌡 Cases: ${fmt(data.cases)} (today: ${fmt(data.todayCases)})\n💀 Deaths: ${fmt(data.deaths)} (today: ${fmt(data.todayDeaths)})\n💚 Recovered: ${fmt(data.recovered)}\n🟠 Active: ${fmt(data.active)} · Critical: ${fmt(data.critical)}\n🧪 Tests: ${fmt(data.tests)}\n📆 Source updated: ${when}${stale ? '\n⚠️ This source data is old — treat it as historical, not current.' : ''}`);
    } catch (err) {
      if (/404/.test(err?.message || '')) return reply(sock, m, from, `❌ Could not find COVID-19 stats for "${country}". Check the country name and try again.`);
      console.error('[COVID]', err?.message);
      await reply(sock, m, from, '❌ COVID-19 stats are unavailable right now. Please try again later.');
    }
  },
};
