/**
 * scheduler.js — scheduled daily messages to owner
 *
 * All times are Africa/Nairobi (EAT, UTC+3) regardless of server timezone.
 *
 * Good morning : 07:00 EAT  (GOODMORNING_HOUR / GOODMORNING_MINUTE)
 * Good night   : 22:30 EAT  (GOODNIGHT_HOUR   / GOODNIGHT_MINUTE)
 *
 * Global holidays: on a holiday, the morning message is replaced with a
 * holiday-themed greeting. Good night stays normal.
 *
 * Override via env vars (0-23 / 0-59):
 *   GOODMORNING_HOUR, GOODMORNING_MINUTE
 *   GOODNIGHT_HOUR,   GOODNIGHT_MINUTE
 */

import { getBotName } from './botname.js';

const TIMEZONE  = 'Africa/Nairobi';

const GOODMORNING_HOUR   = parseInt(process.env.GOODMORNING_HOUR   ?? '7',  10);
const GOODMORNING_MINUTE = parseInt(process.env.GOODMORNING_MINUTE ?? '0',  10);
const GOODNIGHT_HOUR     = parseInt(process.env.GOODNIGHT_HOUR     ?? '22', 10);
const GOODNIGHT_MINUTE   = parseInt(process.env.GOODNIGHT_MINUTE   ?? '30', 10);

// ─── global holidays (MM-DD → greeting) ─────────────────────────────────────
// Fixed-date only — works every year, no calculation, no yearly updates.
// To add/remove a holiday, just edit this table.

const GLOBAL_HOLIDAYS = {
  '01-01': { name: "New Year's Day",       emoji: '🎉', wish: 'Happy New Year! May this year bring you wins, health, and peace.' },
  '02-14': { name: "Valentine's Day",      emoji: '❤️', wish: "Happy Valentine's Day! Spread love, receive love." },
  '03-08': { name: "International Women's Day", emoji: '🌸', wish: "Happy Women's Day! Celebrating the strength and brilliance of women everywhere." },
  '04-01': { name: "April Fools' Day",     emoji: '🤡', wish: "Happy April Fools'! Don't believe everything you read today 😄" },
  '04-22': { name: "Earth Day",            emoji: '🌍', wish: 'Happy Earth Day! Take care of the only home we have.' },
  '05-01': { name: "Labour Day",           emoji: '🛠️', wish: 'Happy Labour Day! Honouring every worker who builds the world.' },
  '06-05': { name: "World Environment Day", emoji: '🌱', wish: 'Happy World Environment Day! Small actions, big impact.' },
  '06-21': { name: "Father's Day",         emoji: '👔', wish: "Happy Father's Day! To every dad holding it down." },
  '09-21': { name: "International Day of Peace", emoji: '🕊️', wish: 'Happy Peace Day! May peace find you and stay with you.' },
  '10-31': { name: "Halloween",            emoji: '🎃', wish: 'Happy Halloween! Stay spooky, stay safe.' },
  '12-24': { name: "Christmas Eve",        emoji: '🎄', wish: 'Merry Christmas Eve! The magic starts tonight.' },
  '12-25': { name: "Christmas Day",        emoji: '🎄', wish: 'Merry Christmas! May your day be full of joy, family, and good food.' },
  '12-26': { name: "Boxing Day",           emoji: '🎁', wish: 'Happy Boxing Day! Unwrap, relax, and enjoy.' },
  '12-31': { name: "New Year's Eve",       emoji: '🥂', wish: "Happy New Year's Eve! Finish the year strong." },
};

function getHoliday(month, day) {
  const key = `${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return GLOBAL_HOLIDAYS[key] || null;
}

// ─── message builders ────────────────────────────────────────────────────────

function buildMorningMessages(name) {
    return [
        `╭⊷『 ☀️ GOOD MORNING 』\n│\n` +
        `├⊷ *To:* Owner 👑\n` +
        `├⊷ *Wish:* Have a great day! 🌅\n` +
        `├⊷ *Note:* Rise and conquer today 💪\n` +
        `├⊷ *Anti-delete:* ✅ Running\n` +
        `├⊷ *Status Detect:* ✅ Watching\n` +
        `├⊷ *Anti-ViewOnce:* ✅ Active\n` +
        `└⊷ *Connection:* ✅ Stable\n\n` +
        `╰⊷ *${name} Online* 🐾`,

        `╭⊷『 ☀️ GOOD MORNING 』\n│\n` +
        `├⊷ *To:* Boss 👑\n` +
        `├⊷ *Wish:* New day, new wins! 🌤️\n` +
        `├⊷ *Note:* You've got this today 🔥\n` +
        `├⊷ *Anti-delete:* ✅ Running\n` +
        `├⊷ *All systems:* ✅ Active\n` +
        `├⊷ *Security:* ✅ Protected\n` +
        `└⊷ *Speed:* ✅ Optimized\n\n` +
        `╰⊷ *${name} ready for the day* 🤖`,

        `╭⊷『 ☀️ GOOD MORNING 』\n│\n` +
        `├⊷ *To:* Owner 👑\n` +
        `├⊷ *Wish:* Start strong today! 🌞\n` +
        `├⊷ *Note:* Make today count 🏆\n` +
        `├⊷ *Anti-delete:* ✅ Running\n` +
        `├⊷ *Commands:* ✅ Ready\n` +
        `├⊷ *Connection:* ✅ Stable\n` +
        `└⊷ *Status:* ✅ Online 24/7\n\n` +
        `╰⊷ *${name} is with you* 🤖`,
    ];
}

function buildNightMessages(name) {
    return [
        `╭⊷『 🌙 GOOD NIGHT 』\n│\n` +
        `├⊷ *To:* Owner 👑\n` +
        `├⊷ *Wish:* Sweet dreams 😴\n` +
        `├⊷ *Note:* You deserve the rest ✨\n` +
        `├⊷ *Anti-delete:* ✅ Running\n` +
        `├⊷ *Status Detect:* ✅ Watching\n` +
        `├⊷ *Anti-ViewOnce:* ✅ Active\n` +
        `└⊷ *Connection:* ✅ Stable\n\n` +
        `╰⊷ *${name} is keeping watch* 🤖`,

        `╭⊷『 🌙 GOOD NIGHT 』\n│\n` +
        `├⊷ *To:* Boss 👑\n` +
        `├⊷ *Wish:* Sleep tight 💫\n` +
        `├⊷ *Note:* You worked hard today ⭐\n` +
        `├⊷ *Anti-delete:* ✅ Running\n` +
        `├⊷ *All systems:* ✅ Active\n` +
        `├⊷ *Security:* ✅ Protected\n` +
        `└⊷ *Speed:* ✅ Optimized\n\n` +
        `╰⊷ *${name} never sleeps* 🤖`,

        `╭⊷『 🌙 GOOD NIGHT 』\n│\n` +
        `├⊷ *To:* Owner 👑\n` +
        `├⊷ *Wish:* Rest well tonight 🌟\n` +
        `├⊷ *Note:* Tomorrow will be great 💪\n` +
        `├⊷ *Anti-delete:* ✅ Running\n` +
        `├⊷ *Commands:* ✅ Ready\n` +
        `├⊷ *Connection:* ✅ Stable\n` +
        `└⊷ *Status:* ✅ Online 24/7\n\n` +
        `╰⊷ *${name} Online* 🐾`,
    ];
}

// Holiday-themed morning message (replaces the normal one on a holiday)
function buildHolidayMessage(name, holiday) {
    return `╭⊷『 ${holiday.emoji} ${holiday.name.toUpperCase()} 』\n│\n` +
        `├⊷ *To:* Owner 👑\n` +
        `├⊷ *Today:* ${holiday.name}\n` +
        `├⊷ *Wish:* ${holiday.wish}\n` +
        `├⊷ *Anti-delete:* ✅ Running\n` +
        `├⊷ *All systems:* ✅ Active\n` +
        `├⊷ *Connection:* ✅ Stable\n` +
        `└⊷ *Status:* ✅ Online 24/7\n\n` +
        `╰⊷ *${name} wishes you well* 🤖`;
}

// ─── state ───────────────────────────────────────────────────────────────────

let _sock           = null;
let _intervalId     = null;
let _lastMorningKey = '';   // YYYY-MM-DD — fixes the day-of-month edge case
let _lastNightKey   = '';

// ─── helpers ─────────────────────────────────────────────────────────────────

function getNairobiTime() {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: TIMEZONE,
        hour:     'numeric',
        minute:   'numeric',
        day:      'numeric',
        month:    'numeric',
        year:     'numeric',
        hour12:   false
    }).formatToParts(now);
    const get = type => parseInt(parts.find(p => p.type === type)?.value ?? '0', 10);
    const h = get('hour'), min = get('minute');
    const day = get('day'), month = get('month'), year = get('year');
    const dateKey = `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    return { h, min, day, month: month - 1, year, dateKey }; // month 0-based for getHoliday
}

function random(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

// ─── main tick ───────────────────────────────────────────────────────────────

async function checkAndSend() {
    if (!_sock) return;

    const ownerJid = global.OWNER_CLEAN_JID;
    if (!ownerJid) return;

    const { h, min, month, day, dateKey } = getNairobiTime();
    const name = getBotName() || 'Wish-Bot';

    // ── Morning (or holiday greeting) ──
    if (h === GOODMORNING_HOUR && min === GOODMORNING_MINUTE && dateKey !== _lastMorningKey) {
        _lastMorningKey = dateKey;
        try {
            const holiday = getHoliday(month, day);
            const text = holiday
                ? buildHolidayMessage(name, holiday)
                : random(buildMorningMessages(name));
            await _sock.sendMessage(ownerJid, { text });
            console.log(`[scheduler] ✅ ${holiday ? holiday.name : 'Good morning'} sent at ${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')} EAT`);
        } catch (e) {
            console.log(`[scheduler] ❌ Failed to send morning: ${e.message}`);
        }
    }

    // ── Night (always normal) ──
    if (h === GOODNIGHT_HOUR && min === GOODNIGHT_MINUTE && dateKey !== _lastNightKey) {
        _lastNightKey = dateKey;
        try {
            await _sock.sendMessage(ownerJid, { text: random(buildNightMessages(name)) });
            console.log(`[scheduler] ✅ Good night sent at ${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')} EAT`);
        } catch (e) {
            console.log(`[scheduler] ❌ Failed to send good night: ${e.message}`);
        }
    }
}

// ─── exports ─────────────────────────────────────────────────────────────────

export function startScheduler(sock) {
    _sock = sock;
    if (_intervalId) clearInterval(_intervalId);

    setTimeout(checkAndSend, 15 * 1000);
    _intervalId = setInterval(checkAndSend, 60 * 1000);

    const { h, min } = getNairobiTime();
    globalThis._wolfSysStats = globalThis._wolfSysStats || {};
    globalThis._wolfSysStats.schedulerEAT = `${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')} EAT`;
}

export function updateSchedulerSock(sock) {
    _sock = sock;
}

export function stopScheduler() {
    if (_intervalId) { clearInterval(_intervalId); _intervalId = null; }
}
