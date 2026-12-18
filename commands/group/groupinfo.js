import { getOwnerName } from '../../lib/menuHelper.js';

// Diag must bypass index.js's console hijack (UltraCleanLogger drops /
// reformats console.log lines, incl. during startup phase) — same trap
// that hid the [ABOUT] logs. Write straight to stdout.
const diagLog = (line) => { try { process.stdout.write(`[groupinfo] ${line}\n`); } catch {} };
const asText = (v) => {
    if (typeof v === 'string') return v.trim() || null;
    if (Buffer.isBuffer(v)) return v.toString().trim() || null;
    return null;
};
// Stores/caches in this codebase are sometimes Maps, sometimes plain
// objects — .get?.() silently misses the plain-object form.
const lookup = (store, key) => {
    if (!store) return null;
    try { if (typeof store.get === 'function') return store.get(key) || null; } catch {}
    if (Array.isArray(store)) return store.find(x => x?.id === key || x?.jid === key) || null;
    if (typeof store === 'object') return store[key] || null;
    return null;
};
// Recursively hunt a binary node tree for a group name: any
// subject/name/notify/title attr, or <subject>/<name>/<title> child text.
// extractGroupMetadata only reads group.attrs.subject, so a name carried
// anywhere else was dropped (live: every parsed source subject=false).
const findNameInNode = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 6) return null;
    const attrs = node.attrs || {};
    for (const k of ['subject', 'name', 'notify', 'title']) {
        const v = asText(attrs[k]);
        if (v) return { name: v, via: `${node.tag || '?'}@${k}` };
    }
    const kids = Array.isArray(node.content) ? node.content : [];
    for (const c of kids) {
        if (['subject', 'name', 'title'].includes(c?.tag)) {
            const v = asText(c.content) || asText(c.attrs?.subject) || asText(c.attrs?.name);
            if (v) return { name: v, via: `<${c.tag}>` };
        }
    }
    for (const c of kids) {
        const hit = findNameInNode(c, depth + 1);
        if (hit) return hit;
    }
    return null;
};
const nodeShape = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 3) return '-';
    const kids = Array.isArray(node.content) ? node.content : [];
    const head = `${node.tag || '?'}[${Object.keys(node.attrs || {}).join(',')}]`;
    return kids.length ? `${head}{${kids.map(c => nodeShape(c, depth + 1)).join(' ')}}` : head;
};

export default {
    name: 'groupinfo',
    alias: ['ginfo', 'groupdetails'],
    aliases: ['ginfo', 'groupdetails'],
    description: 'Shows detailed group information',
    category: 'group',

    // NOTE: 4th arg from the handler is PREFIX (5th is extra), not metadata.
    // The old version treated it as cached metadata; a partial object with
    // an id but no subject skipped the fetch and printed "Name: N/A".
    // Always fetch fresh metadata. Invite-link behaviour unchanged.
    async execute(sock, msg, args = [], PREFIX = '.', extra = {}) {
        const sender = msg.key.remoteJid;
        if (!sender.endsWith('@g.us')) {
            return sock.sendMessage(sender, {
                text: '❌ This command can only be used in groups.'
            }, { quoted: msg });
        }

        diagLog(`start chat=group prefix=${PREFIX}`);
        try {
            // Merge every source we have: fresh fetch can return a partial
            // object without subject (live "Name: Unknown group"), while the
            // dispatcher's cache / extra usually has the real subject.
            const cachedRaw = lookup(globalThis.groupMetadataCache, sender);
            // Merge ignoring undefined/null/'' so a partial source (cache
            // entry {data,ts}, fresh fetch without subject) can never
            // overwrite a real subject from another source. Object.assign
            // did exactly that.
            const merge = (base, src) => {
                if (!src || typeof src !== 'object') return base;
                for (const [k, v] of Object.entries(src)) {
                    if (v !== undefined && v !== null && v !== '') base[k] = v;
                }
                return base;
            };
            let groupInfo = {};
            for (const s of [extra?.groupMetadata, extra?.metadata, cachedRaw?.data, cachedRaw]) merge(groupInfo, s);
            const chatStore = lookup(extra?.store?.chats, sender) || lookup(sock.store?.chats, sender)
                || lookup(globalThis.chats, sender) || extra?.chat || null;
            if (chatStore) merge(groupInfo, { subject: asText(chatStore.subject) || asText(chatStore.name), notify: asText(chatStore.notify) });
            // Name cache was previously only consulted inside the raw-query
            // branch, so it was unreachable when sock.query was missing.
            const cachedName = asText(lookup(globalThis.groupNameCache, sender));
            if (!groupInfo.subject && cachedName) groupInfo.subject = cachedName;
            if (groupInfo.subject) groupInfo.subject = asText(groupInfo.subject);
            const keysOf = (o) => o && typeof o === 'object' ? Object.keys(o).slice(0, 25).join(',') : '-';
            const diag = [`cacheSubject=${!!cachedRaw?.data?.subject}`, `cacheKeys=${keysOf(cachedRaw?.data)}`,
                `extraKeys=${keysOf(extra)}`, `extraMetaSubject=${!!(extra?.groupMetadata?.subject || extra?.metadata?.subject)}`,
                `chatStoreSubject=${!!(chatStore?.subject || chatStore?.name)}`, `chatStoreKeys=${keysOf(chatStore)}`,
                `cachedName=${!!cachedName}`];
            // Always fetch fresh at least once (participants/creation), even
            // if a cached subject exists; retry only while subject missing.
            for (let attempt = 0; attempt < 2 && (attempt === 0 || !groupInfo.subject); attempt++) {
                try {
                    const fresh = await sock.groupMetadata(sender);
                    diag.push(`fresh${attempt}=${!!fresh?.subject}/${!!fresh?.notify} s_t=${fresh?.subjectTime || 0} addr=${fresh?.addressingMode || '-'} freshKeys=${keysOf(fresh)}`);
                    merge(groupInfo, fresh);
                } catch (e) { diag.push(`fresh${attempt}Err=${e.message}`); }
            }
            if (!groupInfo.subject && typeof sock.groupFetchAllParticipating === 'function') {
                try {
                    const all = await sock.groupFetchAllParticipating();
                    const found = all?.[sender]
                        || Object.values(all || {}).find(g => g?.id === sender || String(g?.id || '').split('@')[0] === sender.split('@')[0]);
                    diag.push(`all=${!!found?.subject}/${!!found?.notify} allCount=${Object.keys(all || {}).length} foundKeys=${keysOf(found)}`);
                    merge(groupInfo, found);
                } catch (e) { diag.push(`allErr=${e.message}`); }
            }
            // Raw w:g2 query fallback: extractGroupMetadata only reads
            // group.attrs.subject; if the server carries the name in a
            // child node / other attr it is dropped (live: every parsed
            // source subject=false). Search the whole node tree, and log
            // the node shape (tags + attr KEYS only) via stdout so the
            // next live run shows exactly where the name lives.
            if (!groupInfo.subject && typeof sock.query === 'function') {
                try {
                    // Variants: interactive (same as groupMetadata),
                    // plain query, query+description. LID-addressed
                    // groups can return subject='' on one form only.
                    const variants = [
                        [{ tag: 'query', attrs: { request: 'interactive' } }],
                        [{ tag: 'query', attrs: {} }],
                        [{ tag: 'query', attrs: { request: 'interactive' } }, { tag: 'description', attrs: {} }],
                    ];
                    for (let vi = 0; vi < variants.length && !groupInfo.subject; vi++) {
                        try {
                            const node = await sock.query({ tag: 'iq', attrs: { type: 'get', xmlns: 'w:g2', to: sender }, content: variants[vi] });
                            const hit = findNameInNode(node);
                            const gNode = (node?.content || []).find(c => c.tag === 'group');
                            diag.push(`raw${vi}Shape=${nodeShape(node)} raw${vi}Name=${hit ? hit.via : 'none'} raw${vi}_s_t=${gNode?.attrs?.s_t || 0} raw${vi}Addr=${gNode?.attrs?.addressing_mode || '-'}`);
                            if (hit) groupInfo.subject = hit.name;
                        } catch (e) { diag.push(`raw${vi}Err=${e.message}`); }
                    }
                } catch (e) { diag.push(`rawErr=${e.message}`); }
            }
            // Raw participating-list fallback: same list groupFetchAll-
            // Participating parses, but searched unparsed for this group.
            if (!groupInfo.subject && typeof sock.query === 'function') {
                try {
                    const node = await sock.query({ tag: 'iq', attrs: { to: '@g.us', xmlns: 'w:g2', type: 'get' },
                        content: [{ tag: 'participating', attrs: {}, content: [
                            { tag: 'participants', attrs: {} }, { tag: 'description', attrs: {} }] }] });
                    const groupsNode = (node?.content || []).find(c => c.tag === 'groups');
                    const mine = (groupsNode?.content || []).filter(c => c.tag === 'group')
                        .find(g => String(g.attrs?.id || '').split('@')[0] === sender.split('@')[0]);
                    const hit = mine ? findNameInNode(mine) : null;
                    diag.push(`rawPartGroups=${(groupsNode?.content || []).length} rawPartMine=${!!mine} rawPartShape=${mine ? nodeShape(mine) : '-'} rawPartName=${hit ? hit.via : 'none'}`);
                    if (hit) groupInfo.subject = hit.name;
                } catch (e) { diag.push(`rawPartErr=${e.message}`); }
            }
            // wolfsocket extractGroupMetadata: subject=attrs.subject,
            // notify=attrs.notify — some group nodes carry name only there.
            if (!groupInfo.subject && groupInfo.notify) groupInfo.subject = asText(groupInfo.notify);
            // Last resort, WhatsApp-style unnamed-group title: server
            // subject is genuinely empty (attr present, value none,
            // s_t=0) — WA itself then titles the chat from participant
            // names. Derive from contactNames/username, excluding self.
            if (!groupInfo.subject && Array.isArray(groupInfo.participants)) {
                const selfNums = new Set([sock.user?.id, sock.user?.lid].filter(Boolean)
                    .map(j => String(j).split('@')[0].split(':')[0]));
                const names = [];
                for (const pt of groupInfo.participants) {
                    const nums = [pt.id, pt.lid, pt.phoneNumber].filter(Boolean)
                        .map(j => String(j).split('@')[0].split(':')[0]);
                    if (nums.some(n => selfNums.has(n))) continue;
                    const nm = asText(pt.notify) || asText(pt.name) || asText(pt.pushName)
                        || nums.map(n => asText(globalThis.contactNames?.get?.(n))).find(Boolean)
                        || asText(pt.username);
                    if (nm && !names.includes(nm)) names.push(nm);
                }
                if (names.length) {
                    groupInfo.subject = names.length === 1 ? names[0]
                        : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
                    diag.push(`nameVia=participants(${names.length})`);
                }
            }
            if (groupInfo.subject) {
                try {
                    if (!(globalThis.groupNameCache instanceof Map)) globalThis.groupNameCache = new Map();
                    globalThis.groupNameCache.set(sender, groupInfo.subject);
                } catch {}
            }
            diagLog(`subject=${!!groupInfo.subject} name=${groupInfo.subject || '-'} ${diag.join(' ')}`);

            const groupName = groupInfo.subject || groupInfo.name || 'Unknown group';
            const groupDesc = groupInfo.desc || groupInfo.description || 'No Description';
            const participants = Array.isArray(groupInfo.participants) ? groupInfo.participants : [];
            const memberCount = groupInfo.size || participants.length || 0;
            const isRestricted = groupInfo.restrict || false;
            const groupMode = isRestricted ? '🔒 Restricted (Admin Only)' : '🔓 Open for All Members';

            const ts = groupInfo.creation || groupInfo.createdAt || null;
            let creationDate = 'Unknown';
            if (ts) {
                const d = new Date(Number(ts) > 1e12 ? Number(ts) : Number(ts) * 1000);
                if (!isNaN(d)) {
                    creationDate = d.toLocaleDateString('en-KE', {
                        timeZone: 'Africa/Nairobi',
                        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
                    });
                }
            }

            const superAdmin = participants.find(p => p.admin === 'superadmin');
            const adminCount = participants.filter(p => p.admin === 'admin' || p.admin === 'superadmin').length;
            let superAdminInfo = 'Unknown';
            const ownerJid = superAdmin?.id || groupInfo.owner || null;
            if (ownerJid) superAdminInfo = `@${String(ownerJid).split('@')[0].split(':')[0]}`;
            const mentions = ownerJid ? [ownerJid] : [];

            const infoText =
                '┏━━━━━━━━━━━━━━━━━━━━\n' +
                '┃ 🤖 *GROUP INFORMATION*\n' +
                '┣━━━━━━━━━━━━━━━━━━━━\n' +
                `┃ 📛 *Name:* ${groupName}\n` +
                `┃ 🆔 *ID:* ${sender}\n` +
                '┣━━━━━━━━━━━━━━━━━━━━\n' +
                `┃ 👑 *Super Admin:* ${superAdminInfo}\n` +
                `┃ ⭐ *Total Admins:* ${adminCount}\n` +
                `┃ 👥 *Total Members:* ${memberCount}\n` +
                '┣━━━━━━━━━━━━━━━━━━━━\n' +
                '┃ 📜 *Description:*\n' +
                `┃ ${groupDesc}\n` +
                '┣━━━━━━━━━━━━━━━━━━━━\n' +
                `┃ 📅 *Created:* ${creationDate}\n` +
                `┃ 🔧 *Mode:* ${groupMode}\n` +
                '┣━━━━━━━━━━━━━━━━━━━━\n' +
                `┃ > Powered by ${String(getOwnerName() || 'Wish-Bot').toUpperCase()} TECH\n` +
                '┗━━━━━━━━━━━━━━━━━━━━';

            let profilePicture = null;
            try { profilePicture = await sock.profilePictureUrl(sender, 'image'); } catch {}

            if (profilePicture) {
                try {
                    const res = await fetch(profilePicture);
                    const buffer = Buffer.from(await res.arrayBuffer());
                    if (buffer.length > 1000) {
                        return await sock.sendMessage(sender, {
                            image: buffer, caption: infoText, mentions
                        }, { quoted: msg });
                    }
                } catch {}
            }
            await sock.sendMessage(sender, { text: infoText, mentions }, { quoted: msg });
        } catch (err) {
            diagLog(`error=${err.message}`);
            await sock.sendMessage(sender, {
                text: '❌ Failed to fetch group info. Please try again.'
            }, { quoted: msg });
        }
    }
};
