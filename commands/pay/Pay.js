import * as db from '../../lib/database.js';

const CONFIG = {
    BASE:       'https://api.prowlpay.co.ke/v1',
    MIN_AMOUNT: 1,
    MAX_AMOUNT: 10000,
    KEY_DB:     'prowlpay_key',
    CHANNEL_DB: 'prowlpay_channel_id',
};

function normalizePhone(input) {
    const n = String(input || '').replace(/\D/g, '');
    if (/^254\d{9}$/.test(n)) return n;
    if (/^0\d{9}$/.test(n))   return '254' + n.slice(1);
    return null;
}

function makeRef() {
    return 'P' + Date.now().toString(36).slice(-7).toUpperCase();
}

async function getApiKey() {
    try {
        const stored = await db.getConfig(CONFIG.KEY_DB, null);
        if (stored && typeof stored === 'string' && stored.startsWith('pwp_')) return stored;
    } catch { /* fall through */ }
    return process.env.PROWLPAY_API_KEY || null;
}

async function api(path, opts = {}) {
    const key = await getApiKey();
    if (!key) throw new Error('NO_KEY');
    const r = await fetch(`${CONFIG.BASE}${path}`, {
        ...opts,
        headers: {
            'Authorization': `Bearer ${key}`,
            'Accept': 'application/json',
            ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
            ...(opts.headers || {})
        }
    });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: r.status, json };
}

const FORBIDDEN = `┌─⧭⊷ ❌ *FORBIDDEN*\n├◆ Only the bot owner can use *.pay*\n└─⧭⊷ \n> *Powered by Wish-Bot*`;
const SETKEY_HELP = `┌─⧭⊷ 🔑 *NO API KEY SET*\n├◆ Set one with *.pay setkey <pwp_live_...>*\n├◆ Or set env var PROWLPAY_API_KEY\n└─⧭⊷ \n> *Powered by Wish-Bot*`;

async function getChannelId() {
    try { const v = await db.getConfig(CONFIG.CHANNEL_DB, null); return typeof v === 'string' && v ? v : null; }
    catch { return null; }
}
function channelLines(channels, selected) {
    return channels.map((c,i)=>`├◆ *${i+1}.* *${c.label||c.method||'Channel'}* (${c.method||'?'}) ${c.account||''}${c.isFavorite?' ⭐':''}${selected&&c.id===selected?' ✅ selected':''}`).join('\n');
}
async function fetchChannels(){ const r=await api('/payment-channels'); if(r.status>=400||r.json?.success===false) return {error:r}; return {channels:Array.isArray(r.json?.data)?r.json.data:(Array.isArray(r.json)?r.json:[])}; }
async function listChannels(sock,msg,chatId,PREFIX) {
    let r; try { r=await api('/payment-channels'); } catch(e){ if(e.message==='NO_KEY') return sock.sendMessage(chatId,{text:SETKEY_HELP},{quoted:msg}); throw e; }
    if (r.status>=400 || r.json?.success===false) return sock.sendMessage(chatId,{text:`┌─⧭⊷ ❌ *CHANNELS FAILED*\n├◆ HTTP ${r.status}\n├◆ ${r.json?.message||'Unknown error'}\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg});
    const channels=Array.isArray(r.json?.data)?r.json.data:(Array.isArray(r.json)?r.json:[]);
    const selected=await getChannelId();
    if(!channels.length) return sock.sendMessage(chatId,{text:`┌─⧭⊷ 📡 *PAYMENT CHANNELS*\n├◆ No channels found. Add Till/Paybill in ProwlPay dashboard → Settlements.\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg});
    return sock.sendMessage(chatId,{text:`┌─⧭⊷ 📡 *PAYMENT CHANNELS*\n${channelLines(channels,selected)}\n├◆ Select: *${PREFIX}pay setchannel <number>*\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg});
}
async function setChannel(sock,msg,chatId,PREFIX,id) {
    if(!id) return sock.sendMessage(chatId,{text:`┌─⧭⊷ 📡 *SET CHANNEL*\n├◆ *${PREFIX}pay setchannel <number>*\n├◆ *${PREFIX}pay channel list* — see numbers\n├◆ *${PREFIX}pay setchannel clear* — use default\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg});
    if(id.toLowerCase()==='clear'){ await db.setConfig(CONFIG.CHANNEL_DB,null); return sock.sendMessage(chatId,{text:`┌─⧭⊷ ✅ *CHANNEL CLEARED*\n├◆ STK pushes use ProwlPay default destination\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg}); }
    if(/^\d+$/.test(id)){ let f; try{f=await fetchChannels();}catch(e){ if(e.message==='NO_KEY') return sock.sendMessage(chatId,{text:SETKEY_HELP},{quoted:msg}); throw e; } const n=parseInt(id,10); const c=f.channels?.[n-1]; if(!c) return sock.sendMessage(chatId,{text:`┌─⧭⊷ ❌ *CHANNEL NOT FOUND*\n├◆ Pick a number from *${PREFIX}pay channel list*\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg}); await db.setConfig(CONFIG.CHANNEL_DB,c.id); return sock.sendMessage(chatId,{text:`┌─⧭⊷ ✅ *CHANNEL SET*\n├◆ *${n}.* *${c.label||c.method||'Channel'}* (${c.method||'?'}) ${c.account||''}\n├◆ STK pushes now go to this destination\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg}); }
    let r; try { r=await api('/payment-channels/'+encodeURIComponent(id)); } catch(e){ if(e.message==='NO_KEY') return sock.sendMessage(chatId,{text:SETKEY_HELP},{quoted:msg}); throw e; }
    if(r.status>=400||r.json?.success===false) return sock.sendMessage(chatId,{text:`┌─⧭⊷ ❌ *CHANNEL NOT FOUND*\n├◆ Check number with *${PREFIX}pay channel list*\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg});
    const c=r.json?.data||r.json||{}; await db.setConfig(CONFIG.CHANNEL_DB,c.id||id);
    return sock.sendMessage(chatId,{text:`┌─⧭⊷ ✅ *CHANNEL SET*\n├◆ *${c.label||c.method||'Channel'}* (${c.method||'?'}) ${c.account||''}\n├◆ STK pushes now go to this destination\n└─⧭⊷ \n> *Powered by Wish-Bot*`},{quoted:msg});
}

export default {
    name: 'pay',
    alias: ['stkpush'],
    description: 'Send an M-Pesa STK push',
    category: 'owner',
    ownerOnly: true,
    sudoAllowed: false,

    async execute(sock, msg, args, PREFIX, extra) {
        const chatId = msg.key.remoteJid;
        const { jidManager } = extra || {};

        // Belt-and-braces: loader may already enforce ownerOnly,
        // but check again so .pay can't leak if that changes.
        if (!jidManager || !jidManager.isOwner(msg)) {
            return sock.sendMessage(chatId, { text: FORBIDDEN }, { quoted: msg });
        }

        const sub = (args[0] || '').toLowerCase();

        // ---- .pay setkey <key|clear> ----
        if (sub === 'setkey') {
            const newKey = (args[1] || '').trim();
            if (!newKey) {
                return sock.sendMessage(chatId, {
                    text: `┌─⧭⊷ 🔑 *SETKEY*\n├◆ ${PREFIX}pay setkey <pwp_live_...>*\n├◆ ${PREFIX}pay setkey clear* — revert to env default\n└─⧭⊷ \n> *Powered by Wish-Bot*`
                }, { quoted: msg });
            }

            if (newKey.toLowerCase() === 'clear') {
                try { await db.setConfig(CONFIG.KEY_DB, null); }
                catch (e) {
                    return sock.sendMessage(chatId, {
                        text: `┌─⧭⊷ ❌ *DB ERROR*\n├◆ ${e.message}\n└─⧭⊷ \n> *Powered by Wish-Bot*`
                    }, { quoted: msg });
                }
                const hasEnv = !!process.env.PROWLPAY_API_KEY;
                return sock.sendMessage(chatId, {
                    text: `┌─⧭⊷ ✅ *KEY CLEARED*\n├◆ Reverted to ${hasEnv ? 'env var' : '(none — no key configured)'}\n└─⧭⊷ \n> *Powered by Wish-Bot*`
                }, { quoted: msg });
            }

            if (!newKey.startsWith('pwp_')) {
                return sock.sendMessage(chatId, {
                    text: `┌─⧭⊷ ❌ *INVALID KEY*\n├◆ Key must start with pwp_live_ or pwp_test_\n└─⧭⊷ \n> *Powered by Wish-Bot*`
                }, { quoted: msg });
            }

            try { await db.setConfig(CONFIG.KEY_DB, newKey); }
            catch (e) {
                return sock.sendMessage(chatId, {
                    text: `┌─⧭⊷ ❌ *DB ERROR*\n├◆ Could not save key: ${e.message}\n└─⧭⊷ \n> *Powered by Wish-Bot*`
                }, { quoted: msg });
            }

            const masked = newKey.slice(0, 9) + '…' + newKey.slice(-4);
            return sock.sendMessage(chatId, {
                text: `┌─⧭⊷ ✅ *KEY SAVED*\n├◆ ${masked}\n├◆ Overrides env var until cleared\n└─⧭⊷ \n> *Powered by Wish-Bot*`
            }, { quoted: msg });
        }


        // ---- channel subcommands (must route before phone parsing) ----
        const sub2 = (args[1] || '').toLowerCase();
        if (['setchannel','set-channel','set_channel'].includes(sub)) {
            return setChannel(sock, msg, chatId, PREFIX, (args[1] || '').trim());
        }
        if (['channel','channels','listchannels','list-channels'].includes(sub)) {
            if (['set','select','use'].includes(sub2)) return setChannel(sock, msg, chatId, PREFIX, (args[2] || '').trim());
            if (['clear','reset','none'].includes(sub2)) return setChannel(sock, msg, chatId, PREFIX, 'clear');
            // list / show / bare channel
            return listChannels(sock, msg, chatId, PREFIX);
        }
        if (sub && !/^[+\d]/.test(sub)) {
            return sock.sendMessage(chatId, {
                text: `┌─⧭⊷ 💳 *PAY / STK PUSH*\n├◆ *${PREFIX}pay <phone> <amount>*\n├◆ *${PREFIX}stkpush <phone> <amount>*\n├◆ *${PREFIX}pay channel list*\n├◆ *${PREFIX}pay setchannel <number>*\n├◆ *${PREFIX}pay setkey <key>*\n└─⧭⊷ \n> *Powered by Wish-Bot*`
            }, { quoted: msg });
        }

        // ---- .pay <phone> <amount> ----
        const phoneArg  = args[0];
        const amountArg = args[1];

        if (!phoneArg || !amountArg) {
            return sock.sendMessage(chatId, {
                text: `┌─⧭⊷ 💳 *PAY / STK PUSH*\n├◆ *${PREFIX}pay <phone> <amount>*\n├◆ *${PREFIX}stkpush <phone> <amount>*\n│  └⊷ Example: *${PREFIX}stkpush 0712345678 50*\n├◆ *${PREFIX}pay channel list*\n├◆ *${PREFIX}pay setchannel <number>*\n└─⧭⊷ \n> *Powered by Wish-Bot*`
            }, { quoted: msg });
        }

        const phone = normalizePhone(phoneArg);
        if (!phone) {
            return sock.sendMessage(chatId, {
                text: `┌─⧭⊷ ❌ *INVALID PHONE*\n├◆ Use 07XXXXXXXX or 254XXXXXXXXX\n└─⧭⊷ \n> *Powered by Wish-Bot*`
            }, { quoted: msg });
        }

        const amount = parseInt(amountArg, 10);
        if (!amount || isNaN(amount) || amount < CONFIG.MIN_AMOUNT || amount > CONFIG.MAX_AMOUNT) {
            return sock.sendMessage(chatId, {
                text: `┌─⧭⊷ ❌ *INVALID AMOUNT*\n├◆ Must be KES ${CONFIG.MIN_AMOUNT}–${CONFIG.MAX_AMOUNT}\n└─⧭⊷ \n> *Powered by Wish-Bot*`
            }, { quoted: msg });
        }

        const key = await getApiKey();
        if (!key) return sock.sendMessage(chatId, { text: SETKEY_HELP }, { quoted: msg });

        const reference = makeRef();
        let init;
        try {
            init = await api('/stk-push', {
                method: 'POST',
                body: JSON.stringify({ phone, amount, reference, description: `Payment ${reference}`, ...((await getChannelId()) ? { paymentChannelId: await getChannelId() } : {}) })
            });
        } catch (err) {
            if (err.message === 'NO_KEY') return sock.sendMessage(chatId, { text: SETKEY_HELP }, { quoted: msg });
            return sock.sendMessage(chatId, {
                text: `┌─⧭⊷ ❌ *NETWORK ERROR*\n├◆ ${err.message}\n└─⧭⊷ \n> *Powered by Wish-Bot*`
            }, { quoted: msg });
        }

        if (init.status >= 400 || init.json?.success === false) {
            return sock.sendMessage(chatId, {
                text: `┌─⧭⊷ ❌ *STK FAILED TO SEND*\n├◆ HTTP ${init.status}\n├◆ ${JSON.stringify(init.json?.message || init.json)}\n└─⧭⊷ \n> *Powered by Wish-Bot*`
            }, { quoted: msg });
        }

        await sock.sendMessage(chatId, {
            text: `┌─⧭⊷ 📲 *STK SENT*\n├◆ Amount: *KES ${amount}*\n├◆ To: ${phone}\n├◆ Ref: ${reference}\n│\n├◆ Enter your M-Pesa PIN to confirm\n└─⧭⊷ \n> *Powered by Wish-Bot*`
        }, { quoted: msg });
    }
};
