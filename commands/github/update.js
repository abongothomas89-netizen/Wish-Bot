// commands/github/update.js — WISHBOT self-update (owner/sudo only)
//
// Update source (first match wins):
//   1. UPDATE_ZIP_URL   — direct zip URL. Optional UPDATE_TOKEN is sent as
//                         "Authorization: Bearer <token>".
//   2. UPDATE_REPO      — "owner/repo" or a github.com URL, with
//      UPDATE_BRANCH    — branch name (default "main"). If UPDATE_TOKEN or
//                         GITHUB_TOKEN is set, the private-repo zipball API is
//                         used; otherwise the public archive zip is used.
//   No default remote: automatic startup downloads and the former FOXY gateway
//   fallback are disabled. Configure UPDATE_REPO or UPDATE_ZIP_URL to opt in.
//
// Safety: the zip is validated before anything is touched, user data
// (session, settings, database, .env) is never overwritten, overwritten
// files are backed up first, and a failed apply rolls back.
//
// Restart: after a successful update the bot restarts ITSELF (no manual
// panel restart) by exiting so the host (Pterodactyl/Heroku/pm2) brings it
// back on the new code. Opt out with UPDATE_AUTO_RESTART=false or the
// "no-restart" flag. Check/up-to-date/failed updates never restart.

import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { exec, execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import AdmZip from 'adm-zip';
import { getBotName } from '../../lib/botname.js';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.UPDATE_ROOT
  ? path.resolve(process.env.UPDATE_ROOT)
  : path.resolve(__dirname, '..', '..');

const STATE_FILE = '.update-state.json';
const MAX_ZIP_BYTES = 200 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 180000;

// Paths (relative, top-level unless noted) that an update must never touch.
const PRESERVE_FILES = new Set([
  '.env', 'mysettings.json', 'settings.js', 'config.json', 'owner.json',
  'blocked_users.json', 'group.json', 'baileys_store.json', 'bot_name.json',
  'bot_settings.json', 'bot_mode.json', 'bot_button_mode.json',
  'bot_channel_mode.json', 'bot_owner_contact.json', 'prefix_config.json',
  'anticall.json', 'antiaudio.json', 'antigrouplink.json', 'antiimage.json',
  'antilink.json', 'antimention.json', 'antisticker.json', 'antivideo.json',
  'autoread_settings.json', 'disp_settings.json', 'sticker_config.json',
  'stickers_packs.json', 'collected_stickers.json', 'lid_mappings.json',
  'last_bot_id.json', STATE_FILE,
]);
const PRESERVE_DIRS = new Set([
  'session', 'sessions', 'auth', 'data', 'downloads', 'node_modules',
  '.git', 'logs', 'tmp', 'temp',
]);
const PRESERVE_PATTERNS = [
  /^\.env(\..+)?$/, /\.db(-.+)?$/, /\.sqlite3?(-.+)?$/, /^\.update-backup-/,
];

function isPreserved(rel) {
  const parts = rel.split(/[\\/]/);
  if (PRESERVE_DIRS.has(parts[0])) return true;
  if (parts.length === 1 && PRESERVE_FILES.has(parts[0])) return true;
  return PRESERVE_PATTERNS.some((re) => re.test(parts[parts.length - 1]));
}

function resolveSource() {
  const token = process.env.UPDATE_TOKEN || process.env.GITHUB_TOKEN || '';
  if (process.env.UPDATE_ZIP_URL) {
    return { label: 'custom UPDATE_ZIP_URL', zipUrl: process.env.UPDATE_ZIP_URL, token, versionUrl: null };
  }
  const repoRaw = (process.env.UPDATE_REPO || '').trim();
  if (repoRaw) {
    const branch = process.env.UPDATE_BRANCH || 'main';
    const slug = repoRaw
      .replace(/^git\+/, '')
      .replace(/^https?:\/\/github\.com\//, '')
      .replace(/\.git$/, '')
      .replace(/\/$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(slug)) {
      throw new Error('UPDATE_REPO must look like "owner/repo"');
    }
    return token
      ? {
          label: `${slug}@${branch} (private, token auth)`,
          zipUrl: `https://api.github.com/repos/${slug}/zipball/${branch}`,
          versionUrl: `https://api.github.com/repos/${slug}/commits/${branch}`,
          token,
          githubApi: true,
        }
      : {
          label: `${slug}@${branch} (public archive)`,
          zipUrl: `https://github.com/${slug}/archive/refs/heads/${branch}.zip`,
          versionUrl: `https://api.github.com/repos/${slug}/commits/${branch}`,
          token: '',
          githubApi: true,
        };
  }
  throw new Error('No update source configured. Set UPDATE_REPO or UPDATE_ZIP_URL to enable owner-triggered updates.');
}

function authHeaders(source) {
  const headers = { 'User-Agent': 'WISHBOT-Updater' };
  if (source.token) headers.Authorization = `Bearer ${source.token}`;
  if (source.githubApi) headers.Accept = 'application/vnd.github+json';
  return headers;
}

async function fetchWithTimeout(url, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal, redirect: 'follow' });
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Download timed out');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRemoteVersion(source) {
  if (!source.versionUrl) return null;
  try {
    const res = await fetchWithTimeout(source.versionUrl, { headers: authHeaders(source) });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.sha || data?.version || data?.commit || null;
  } catch {
    return null;
  }
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, STATE_FILE), 'utf8'));
  } catch {
    return {};
  }
}

async function writeState(state) {
  await fsp.writeFile(path.join(ROOT, STATE_FILE), JSON.stringify(state, null, 2));
}

async function downloadZip(source) {
  const res = await fetchWithTimeout(source.zipUrl, { headers: authHeaders(source) });
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 || res.status === 404
      ? ' (private repo? set UPDATE_TOKEN, or check UPDATE_REPO)'
      : '';
    throw new Error(`Download failed: HTTP ${res.status}${hint}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) throw new Error('Downloaded file is empty');
  if (buf.length > MAX_ZIP_BYTES) throw new Error('Update zip is too large');
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error('Downloaded file is not a zip');
  return { buf, sha256: res.headers.get('x-foxy-sha256') || null };
}

// Validate entries and return [{ rel, entry }] with the single top-level
// folder (GitHub zipball style) stripped. Throws on anything suspicious.
function planEntries(zip) {
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  if (!entries.length) throw new Error('Update zip is empty');
  let names = entries.map((e) => e.entryName.replace(/\\/g, '/'));
  const tops = new Set(names.map((n) => n.split('/')[0]));
  let strip = '';
  if (tops.size === 1 && names.every((n) => n.includes('/'))) strip = [...tops][0] + '/';
  const planned = [];
  for (const [i, entry] of entries.entries()) {
    let rel = names[i].slice(strip.length);
    if (!rel) continue;
    if (rel.startsWith('/') || rel.split('/').includes('..')) {
      throw new Error(`Unsafe path in update zip: ${rel}`);
    }
    planned.push({ rel, entry });
  }
  const rels = new Set(planned.map((p) => p.rel));
  if (!rels.has('index.js') || !rels.has('package.json')) {
    throw new Error('Update zip does not look like the bot (missing index.js/package.json)');
  }
  return planned;
}

async function syntaxCheck(file) {
  await execAsync(`node --check ${JSON.stringify(file)}`, { timeout: 30000 });
}

async function applyUpdate(planned, stagingDir) {
  const backupDir = path.join(ROOT, `.update-backup-${Date.now()}`);
  const overwritten = [];
  const added = [];
  let depsChanged = false;
  try {
    // Stage + syntax-check the entry point and this command before touching ROOT.
    for (const rel of ['index.js', 'commands/github/update.js']) {
      const item = planned.find((p) => p.rel === rel);
      if (!item) continue;
      const staged = path.join(stagingDir, rel);
      await fsp.mkdir(path.dirname(staged), { recursive: true });
      await fsp.writeFile(staged, item.entry.getData());
      await syntaxCheck(staged);
    }

    const oldPkg = await fsp.readFile(path.join(ROOT, 'package.json'), 'utf8').catch(() => '');
    const newPkgItem = planned.find((p) => p.rel === 'package.json');
    const newPkg = newPkgItem ? newPkgItem.entry.getData().toString('utf8') : '';
    let oldDeps = {}; let newDeps = {};
    try {
      oldDeps = JSON.parse(oldPkg).dependencies || {};
      newDeps = JSON.parse(newPkg).dependencies || {};
      depsChanged = JSON.stringify(oldDeps) !== JSON.stringify(newDeps);
    } catch { depsChanged = true; }

    await fsp.mkdir(backupDir, { recursive: true });
    for (const { rel, entry } of planned) {
      if (isPreserved(rel)) continue;
      const dest = path.join(ROOT, rel);
      if (fs.existsSync(dest)) {
        const backupPath = path.join(backupDir, rel);
        await fsp.mkdir(path.dirname(backupPath), { recursive: true });
        await fsp.copyFile(dest, backupPath);
        overwritten.push(rel);
      } else {
        added.push(rel);
      }
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.writeFile(dest, entry.getData());
    }
    return { backupDir, overwritten, added, depsChanged, oldDeps, newDeps };
  } catch (err) {
    await rollback(backupDir, overwritten, added).catch(() => {});
    throw err;
  }
}

async function rollback(backupDir, overwritten, added) {
  for (const rel of added) {
    await fsp.rm(path.join(ROOT, rel), { force: true }).catch(() => {});
  }
  for (const rel of overwritten) {
    const src = path.join(backupDir, rel);
    const dest = path.join(ROOT, rel);
    await fsp.mkdir(path.dirname(dest), { recursive: true }).catch(() => {});
    await fsp.copyFile(src, dest).catch(() => {});
  }
  await fsp.rm(backupDir, { recursive: true, force: true }).catch(() => {});
}

// --- Low-memory dependency install -------------------------------------
// A full `npm install` OOMs ("Killed") on small panels (800MiB leon) while
// the bot itself is resident. Instead install ONLY added/changed packages
// (usually 1 small package), with a capped npm heap and few sockets.
// Removed packages are left in place (harmless) rather than pruned.
// Loader deployments: the loader's own package.json may lag the bot's, so
// a panel restart does NOT guarantee new deps exist — targeted install
// into the bot dir is still required and is light enough to succeed.
const NATIVE_PKGS = new Set(['sharp', 'better-sqlite3', 'canvas', 'ffmpeg-static', 'wolfsocket', 'protobufjs']);
const SAFE_PKG = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;
const SAFE_SPEC = /^[a-zA-Z0-9._~^<>=|*xX -]+$/;

function diffDeps(oldDeps = {}, newDeps = {}) {
  const targets = [];
  const removed = [];
  for (const [name, spec] of Object.entries(newDeps)) {
    if (oldDeps[name] !== spec) targets.push({ name, spec: String(spec) });
  }
  for (const name of Object.keys(oldDeps)) {
    if (!(name in newDeps)) removed.push(name);
  }
  return { targets, removed };
}

function isLoaderDeployment(env = process.env, cwd = ROOT) {
  if (['1', 'true', 'yes'].includes(String(env.FOXY_LOADER || '').toLowerCase())) return true;
  const parts = String(cwd).split(/[\\/]/);
  return parts.includes('.foxy');
}

function buildInstallPlan(oldDeps = {}, newDeps = {}, { retry = false } = {}) {
  const { targets, removed } = diffDeps(oldDeps, newDeps);
  const safe = targets.filter((t) => SAFE_PKG.test(t.name) && SAFE_SPEC.test(t.spec));
  const heap = retry ? 192 : 256;
  const env = {
    NODE_OPTIONS: `--max-old-space-size=${heap}`,
    npm_config_maxsockets: retry ? '1' : '2',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_loglevel: 'error',
  };
  if (!safe.length) return { mode: 'skip', targets: [], removed, env, args: [] };
  const needsScripts = safe.some((t) => NATIVE_PKGS.has(t.name));
  if (safe.length <= 8 && safe.length === targets.length) {
    const args = ['install', '--no-save', '--omit=dev', '--no-audit', '--no-fund',
      `--maxsockets=${retry ? 1 : 2}`, '--loglevel=error'];
    if (!needsScripts || retry) args.push('--ignore-scripts');
    for (const t of safe) args.push(`${t.name}@${t.spec.replace(/^[\^~]/, '')}`);
    return { mode: 'targeted', targets: safe, removed, env, args };
  }
  const args = ['install', '--omit=dev', '--no-audit', '--no-fund',
    `--maxsockets=${retry ? 1 : 2}`, '--loglevel=error'];
  if (!needsScripts || retry) args.push('--ignore-scripts');
  return { mode: 'full', targets: safe, removed, env, args };
}

function isOomError(err) {
  const text = `${err?.message || ''} ${err?.stderr || ''} ${err?.signal || ''}`;
  return /killed|out of memory|heap out of memory|ENOMEM/i.test(text) || err?.signal === 'SIGKILL';
}

// Skip targets already installed at a satisfying version (e.g. a pin
// change ^1.0.1 -> 1.1.0 when 1.1.0 is already in node_modules, common on
// loader panels whose root install floats to latest). Checks the bot dir
// and ancestors (loader root node_modules).
function alreadyInstalled(name, spec, cwd = ROOT) {
  const want = String(spec).replace(/^[\^~>=< ]+/, '');
  let dir = cwd;
  for (let i = 0; i < 40; i++) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules', name, 'package.json'), 'utf8'));
      if (pkg.version === want) return true;
      // Installed but different version in nearest node_modules wins at
      // runtime, so a mismatch here means install is genuinely needed.
      return false;
    } catch { /* walk up */ }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return false;
}

async function installDeps({ oldDeps = {}, newDeps = {}, execFileFn = execFileAsync, env = process.env, cwd = ROOT } = {}) {
  const { targets } = diffDeps(oldDeps, newDeps);
  const needed = targets.filter((t) => !alreadyInstalled(t.name, t.spec, cwd));
  if (needed.length !== targets.length) {
    // Rebuild oldDeps so only genuinely-needed targets remain in the diff.
    oldDeps = { ...oldDeps };
    for (const t of targets) if (!needed.includes(t)) oldDeps[t.name] = newDeps[t.name];
  }
  const run = async (plan) => {
    if (plan.mode === 'skip') return plan;
    await execFileFn('npm', plan.args, {
      cwd, timeout: 300000, maxBuffer: 2 * 1024 * 1024,
      env: { ...env, ...plan.env },
    });
    return plan;
  };
  try {
    return await run(buildInstallPlan(oldDeps, newDeps));
  } catch (err) {
    if (!isOomError(err)) throw err;
    // One lighter retry: smaller heap, 1 socket, no install scripts.
    try {
      return await run(buildInstallPlan(oldDeps, newDeps, { retry: true }));
    } catch (err2) {
      const loader = isLoaderDeployment(env, cwd);
      throw new Error(
        `npm install ran out of memory on this host (${err2.message}). ` +
        (loader
          ? 'Restart the panel — the loader fetches the latest build on boot. If it still fails, the loader package.json needs the new dependencies added.'
          : 'Stop other processes or run npm install manually on the host, then restart.'));
    }
  }
}


// --- Auto-restart -------------------------------------------------------
// Exit code is deliberately 1, not 0: panels such as Pterodactyl treat a
// non-zero exit as a crash and auto-restart the server, while exit 0 is
// often treated as an intentional stop and left offline. Heroku/pm2
// restart on either. (pm2 is asked to restart first when detected.)
// Pterodactyl also aborts auto-restart if the process exits <60s after
// starting, so if the bot just booted we wait out the remainder of that
// window (plus margin) before exiting instead of dying into "offline".
const RESTART_EXIT_CODE = 1;
const MIN_UPTIME_BEFORE_RESTART_S = 65;
let restartScheduled = false;

function autoRestartEnabled(flags = [], env = process.env) {
  if (flags.includes('no-restart')) return false;
  const v = String(env.UPDATE_AUTO_RESTART ?? '').trim().toLowerCase();
  return !['false', '0', 'no', 'off'].includes(v);
}

function restartDelayMs(uptimeSeconds = process.uptime()) {
  const waitForPanelWindow = (MIN_UPTIME_BEFORE_RESTART_S - uptimeSeconds) * 1000;
  return Math.max(3000, Math.ceil(waitForPanelWindow));
}

async function restartNow({ exitFn = (code) => process.exit(code), env = process.env } = {}) {
  if (typeof globalThis.preExitSave === 'function') {
    try { await globalThis.preExitSave(); } catch { /* ignore */ }
  }
  if (env.pm_id !== undefined) {
    try {
      await execAsync('pm2 restart all', { timeout: 15000 });
      return 'pm2';
    } catch { /* fall through to exit */ }
  }
  exitFn(RESTART_EXIT_CODE);
  return 'exit';
}

// Schedule the restart exactly once. Injectable timer/exit for tests.
function scheduleRestart({
  delayMs = restartDelayMs(),
  timerFn = setTimeout,
  exitFn,
  env = process.env,
} = {}) {
  if (restartScheduled) return false;
  restartScheduled = true;
  timerFn(() => { restartNow({ exitFn, env }).catch(() => {}); }, delayMs);
  return true;
}

function isAuthorized(m, extra) {
  if (m?.key?.fromMe) return true;
  try {
    if (extra?.isOwner?.() || extra?.isSudo?.()) return true;
  } catch { /* fall through */ }
  const owner = String(process.env.OWNER_NUMBER || extra?.OWNER_NUMBER || '').replace(/\D/g, '');
  const sender = String(m?.key?.participant || m?.key?.remoteJid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  return Boolean(owner && sender && sender === owner);
}

export default {
  name: 'update',
  alias: ['upgrade'],
  description: 'Update bot to the latest version (owner/sudo only)',
  category: 'owner',
  ownerOnly: true,
  usage: 'update [check|soft|force|no-restart]',

  async execute(sock, m, args = [], PREFIX = '.', extra = {}) {
    const jid = m.key.remoteJid;
    const send = (text) => sock.sendMessage(jid, { text }, { quoted: m });

    if (!isAuthorized(m, extra)) {
      return send('❌ Only the bot owner or sudo users can use the update command.');
    }

    const flags = args.map((a) => String(a).toLowerCase());
    if (flags.includes('help')) {
      return send(
        `🔄 *${getBotName()} Update*\n` +
        `• ${PREFIX}update — download + apply latest, then restart\n` +
        `• ${PREFIX}update check — check only, no changes\n` +
        `• ${PREFIX}update soft — apply, then auto-restart\n` +
        `• ${PREFIX}update no-restart — apply only, restart manually later\n` +
        `• ${PREFIX}update force — apply even if version looks current\n\n` +
        'Session, settings and database are preserved.'
      );
    }

    let status;
    const edit = async (text) => {
      try {
        if (status?.key) await sock.sendMessage(jid, { text, edit: status.key });
        else status = await send(text);
      } catch {
        status = await send(text).catch(() => status);
      }
    };

    try {
      const source = resolveSource();
      await edit(`🔄 *${getBotName()} Update*\nSource: ${source.label}\nChecking version...`);

      const remoteVersion = await fetchRemoteVersion(source);
      const state = readState();
      const upToDate = remoteVersion && state.version && remoteVersion === state.version;

      if (flags.includes('check')) {
        return edit(
          upToDate
            ? `✅ *Already up to date*\nVersion: ${String(remoteVersion).slice(0, 12)}\nSource: ${source.label}`
            : `🆕 *Update check*\nCurrent: ${state.version ? String(state.version).slice(0, 12) : 'unknown'}\nLatest: ${remoteVersion ? String(remoteVersion).slice(0, 12) : 'unknown (source has no version info)'}\nSource: ${source.label}\nRun ${PREFIX}update to apply.`
        );
      }
      if (upToDate && !flags.includes('force')) {
        return edit(`✅ *Already up to date*\nVersion: ${String(remoteVersion).slice(0, 12)}\nUse ${PREFIX}update force to reinstall anyway.`);
      }

      await edit('📥 Downloading update...');
      const { buf } = await downloadZip(source);

      let zip;
      try {
        zip = new AdmZip(buf);
      } catch {
        throw new Error('Downloaded zip is corrupt');
      }
      const planned = planEntries(zip);

      const stagingDir = path.join(ROOT, `.update-staging-${Date.now()}`);
      await fsp.mkdir(stagingDir, { recursive: true });
      let result;
      try {
        await edit('🛠️ Applying update (session/settings/database preserved)...');
        result = await applyUpdate(planned, stagingDir);
      } finally {
        await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
      }

      if (result.depsChanged) {
        await edit('📦 Dependencies changed, installing only new/changed packages (low-memory)...');
        try {
          await installDeps({ oldDeps: result.oldDeps, newDeps: result.newDeps });
        } catch (err) {
          await rollback(result.backupDir, result.overwritten, result.added).catch(() => {});
          throw new Error(`npm install failed, update rolled back: ${err.message}`);
        }
      }
      await fsp.rm(result.backupDir, { recursive: true, force: true }).catch(() => {});

      await writeState({
        version: remoteVersion || state.version || null,
        source: source.label,
        updatedAt: new Date().toISOString(),
        filesUpdated: result.overwritten.length + result.added.length,
      }).catch(() => {});

      const summary = `✅ *Update complete*\nFiles: ${result.overwritten.length} updated, ${result.added.length} new\nVersion: ${remoteVersion ? String(remoteVersion).slice(0, 12) : 'latest'}`;
      // Successful update (soft/force/plain): restart automatically so the
      // new code loads without touching the panel. State file is already
      // written above and is preserved across restarts, and loader
      // deployments re-download the same latest build on boot, so this
      // cannot loop — .update only runs when the owner sends it.
      if (!autoRestartEnabled(flags)) {
        return edit(`${summary}\nAuto-restart is off — restart the bot to load the new code.`);
      }
      const delayMs = restartDelayMs();
      const secs = Math.round(delayMs / 1000);
      await edit(`${summary}\n🔄 Restarting automatically in ${secs} second${secs === 1 ? '' : 's'}... The bot will go offline briefly and come back on the new code. If it does not come back, press Restart on your panel/host.`);
      scheduleRestart({ delayMs });
    } catch (err) {
      await edit(
        `❌ *Update failed*\n${err.message || err}\n\n` +
        'Nothing was changed, or the previous version was restored. ' +
        `Try ${PREFIX}update check, or restart the bot if you deployed with the loader (restart fetches the latest build).`
      ).catch(() => {});
    }
  },
};

// Exposed for local tests only; the command loader ignores extra exports.
export const __test = { resolveSource, planEntries, isPreserved, isAuthorized, applyUpdate, rollback, diffDeps, buildInstallPlan, installDeps, alreadyInstalled, isLoaderDeployment, isOomError, ROOT, autoRestartEnabled, restartDelayMs, scheduleRestart, restartNow, RESTART_EXIT_CODE, get restartScheduled() { return restartScheduled; } };
