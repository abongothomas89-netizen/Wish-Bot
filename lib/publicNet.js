// Shared SSRF guard + timed fetch for utility commands (subset B).
import dns from 'node:dns/promises';
import net from 'node:net';

export function isPrivateIP(ip) {
  if (!ip || typeof ip !== 'string') return true;
  const addr = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIPv4(addr)) {
    const [a, b] = addr.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || b === 88)) ||
      (a === 198 && b === 51) || // 198.18/15 left allowed: fake-IP DNS proxies map public hosts there
      (a === 203 && b === 0) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIPv6(addr)) {
    if (addr === '::' || addr === '::1') return true;
    if (addr.startsWith('::ffff:')) return isPrivateIP(addr.slice(7));
    const first = parseInt(addr.split(':')[0] || '0', 16);
    // fe80::/10 link-local, fc00::/7 unique-local, ff00::/8 multicast, 2001:db8::/32 docs
    return (first & 0xffc0) === 0xfe80 || (first & 0xfe00) === 0xfc00 ||
      (first & 0xff00) === 0xff00 || addr.startsWith('2001:db8:') || addr.startsWith('2001:0db8:');
  }
  return true; // not an IP literal -> treat as unsafe here
}

const BLOCKED_HOST = /(^|\.)(localhost|local|internal|intranet|home|lan|corp)$/i;

// Resolve host and require EVERY address to be public. Returns address list.
export async function assertPublicHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || BLOCKED_HOST.test(host)) throw new Error('Blocked host');
  if (net.isIP(host)) {
    if (isPrivateIP(host)) throw new Error('Blocked private/reserved IP');
    return [{ address: host, family: net.isIP(host) }];
  }
  if (!/^[a-z0-9.-]+$/.test(host) || host.includes('..')) throw new Error('Invalid host');
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records.length) throw new Error('Host did not resolve');
  for (const r of records) {
    if (isPrivateIP(r.address)) throw new Error('Host resolves to a private/reserved IP');
  }
  return records;
}

export async function assertPublicHttpUrl(raw) {
  let url;
  try { url = new URL(String(raw).trim()); } catch { throw new Error('Invalid URL'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http/https URLs are allowed');
  if (url.username || url.password) throw new Error('URLs with credentials are not allowed');
  if (url.port && !['80', '443', '8080', '8443'].includes(url.port)) throw new Error('Blocked port');
  await assertPublicHost(url.hostname);
  return url;
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal, redirect: options.redirect || 'follow' });
  } finally { clearTimeout(timer); }
}

export async function fetchJson(url, options = {}, timeoutMs = 12000) {
  const res = await fetchWithTimeout(url, { headers: { accept: 'application/json', ...(options.headers || {}) }, ...options }, timeoutMs);
  if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
  return res.json();
}

export const jidOf = (m, from) => (typeof from === 'string' && from.includes('@') ? from : m?.key?.remoteJid);
export async function reply(sock, m, from, text) {
  const jid = jidOf(m, from);
  if (!jid) return;
  await sock.sendMessage(jid, { text }, { quoted: m });
}
