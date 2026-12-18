// .time [city] — defaults to Africa/Nairobi (foxy's timezone), not UTC.
// Uses built-in Intl instead of moment-timezone so a missing/renamed
// dependency can never break the command, and never prints "undefined".

const CITY_ALIASES = {
    nairobi: 'Africa/Nairobi', kenya: 'Africa/Nairobi', eat: 'Africa/Nairobi',
    kampala: 'Africa/Kampala', dar: 'Africa/Dar_es_Salaam', 'dar es salaam': 'Africa/Dar_es_Salaam',
    lagos: 'Africa/Lagos', accra: 'Africa/Accra', cairo: 'Africa/Cairo',
    johannesburg: 'Africa/Johannesburg', joburg: 'Africa/Johannesburg',
    london: 'Europe/London', paris: 'Europe/Paris', berlin: 'Europe/Berlin',
    dubai: 'Asia/Dubai', mumbai: 'Asia/Kolkata', delhi: 'Asia/Kolkata', india: 'Asia/Kolkata',
    tokyo: 'Asia/Tokyo', beijing: 'Asia/Shanghai', shanghai: 'Asia/Shanghai',
    'new york': 'America/New_York', newyork: 'America/New_York', nyc: 'America/New_York',
    'los angeles': 'America/Los_Angeles', chicago: 'America/Chicago',
    toronto: 'America/Toronto', sydney: 'Australia/Sydney', utc: 'UTC', gmt: 'UTC',
};

function resolveZone(input) {
    if (!input) return 'Africa/Nairobi';
    const key = input.trim().toLowerCase().replace(/_/g, ' ');
    if (CITY_ALIASES[key]) return CITY_ALIASES[key];
    let zones = [];
    try { zones = Intl.supportedValuesOf('timeZone'); } catch {}
    const wanted = key.replace(/\s+/g, '_');
    const match = zones.find(z => z.toLowerCase() === wanted)
        || zones.find(z => z.toLowerCase().endsWith('/' + wanted))
        || zones.find(z => z.toLowerCase().includes(wanted));
    return match || null;
}

export default {
    name: 'time',
    alias: ['clock', 'timezone'],
    aliases: ['clock', 'timezone'],
    category: 'utility',
    description: 'Get current time of any city worldwide 🌍 (default: Nairobi)',
    usage: '.time [city]',

    async execute(sock, m, args = [], PREFIX = '.') {
        const jid = m.key.remoteJid;
        const query = (args || []).join(' ').trim();
        const zone = resolveZone(query);

        if (!zone) {
            return sock.sendMessage(jid, {
                text: `🤖❌ Wish-Bot couldn't find *${query}* in its star map.\nTry: ${PREFIX}time Nairobi | ${PREFIX}time Tokyo | ${PREFIX}time New York`
            }, { quoted: m });
        }

        try {
            const now = new Date();
            const date = new Intl.DateTimeFormat('en-KE', {
                timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
            }).format(now);
            const clock = new Intl.DateTimeFormat('en-KE', {
                timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
            }).format(now);
            const label = zone === 'Africa/Nairobi' ? 'Nairobi, Kenya' : zone.replace(/_/g, ' ');

            const reply =
                `🌙🤖 *Wish-Bot Time* 🤖🌙\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `📍 Location: *${label}*\n` +
                `📅 Date: ${date}\n` +
                `⏰ Time: ${clock}\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `⚡ Wish-Bot guides you through the night.`;

            await sock.sendMessage(jid, { text: reply }, { quoted: m });
        } catch (err) {
            console.error('[time]', err.message);
            await sock.sendMessage(jid, {
                text: '🤖⚠️ Wish-Bot tripped over the clock… try again later.'
            }, { quoted: m });
        }
    }
};
