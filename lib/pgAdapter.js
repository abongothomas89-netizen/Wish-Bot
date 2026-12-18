// ====== lib/pgAdapter.js ======
// Optional PostgreSQL layer for FOXY BOT.
//
// If DATABASE_URL is set in .env, this module opens a connection pool to
// that PostgreSQL server and creates the standard bot tables.
// If DATABASE_URL is NOT set, every exported function is a safe no-op so
// the rest of the bot (which uses SQLite via database.js) is completely
// unaffected.
//
// Usage in other modules:
//   import pg from './pgAdapter.js';
//
//   if (pg.isReady) {
//       await pg.query('INSERT INTO bot_logs (event) VALUES ($1)', ['started']);
//   }
//
// Supported DATABASE_URL formats:
//   postgresql://user:password@host:5432/dbname
//   postgres://user:password@host:5432/dbname?sslmode=require   (Neon / Supabase / Railway)

import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// ── State ──────────────────────────────────────────────────────────────────

let pool        = null;   // pg.Pool instance, null when disabled
let _ready      = false;  // true once tables are verified
let _tableCount = 0;      // number of tables confirmed in public schema

// ── Boot ───────────────────────────────────────────────────────────────────

async function init() {
    const url = process.env.DATABASE_URL;
    if (!url) {
        console.log('[PG] No DATABASE_URL set — running on SQLite only (set DATABASE_URL in .env to enable PostgreSQL)');
        return;
    }

    const { Pool } = require('pg');

    // Decide the initial SSL mode. Cloud providers (Neon, Supabase, Railway,
    // Render) require SSL, but self-hosted PostgreSQL (common on Pterodactyl
    // panels, VPS boxes, Docker networks) usually has SSL disabled entirely —
    // forcing `ssl: {...}` against a server with no SSL support makes `pg`
    // throw "the server does not support SSL connections" and the whole DB
    // layer falls back to SQLite even though the DB is reachable.
    let host = '';
    try { host = new URL(url.replace(/^postgres(ql)?:\/\//, 'http://')).hostname; } catch {}
    const looksLocal = /^(localhost|127\.|::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
        || host.endsWith('.local');
    const explicitDisable = /sslmode=disable/.test(url);
    const explicitRequire = /sslmode=(require|verify-ca|verify-full)/.test(url);
    let useSsl = explicitDisable ? false : (explicitRequire ? true : !looksLocal);

    const tryConnect = async (sslOption) => {
        const candidate = new Pool({
            connectionString: url,
            ssl: sslOption ? { rejectUnauthorized: false } : false,
            max: 5,              // max connections in the pool
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 5_000,
        });
        try {
            const client = await candidate.connect();
            client.release();
            return candidate;
        } catch (err) {
            err._candidatePool = candidate;
            throw err;
        }
    };

    try {
        let failedPool = null;
        try {
            pool = await tryConnect(useSsl);
        } catch (firstErr) {
            failedPool = firstErr._candidatePool || null;
            const msg = (firstErr.message || '').toLowerCase();
            const sslMismatch = msg.includes('does not support ssl') || msg.includes('server does not support ssl')
                || (useSsl && (msg.includes('wrong version number') || msg.includes('econnreset')));
            const noSslButNeedsIt = !useSsl && msg.includes('no encryption');
            if (!explicitDisable && !explicitRequire && (sslMismatch || noSslButNeedsIt)) {
                // Retry once with the opposite SSL setting — this is what makes
                // the same DATABASE_URL work unmodified across Heroku/Neon
                // (needs SSL) and self-hosted panels like Pterodactyl (no SSL).
                useSsl = !useSsl;
                console.log(`[PG] Initial connection failed on SSL mismatch, retrying with ssl=${useSsl}...`);
                pool = await tryConnect(useSsl);
            } else {
                throw firstErr;
            }
        } finally {
            if (failedPool) await failedPool.end().catch(() => {});
        }

        await createTables();
        _ready = true;
        console.log(`[PG] ✅ PostgreSQL connected (ssl=${useSsl}) and tables verified`);
    } catch (err) {
        // Sanitize: only show the first line of the error — strips Node.js
        // "Require stack" lines that expose internal file paths on hosted platforms
        const rawMsg  = err.message || String(err);
        const firstLine = rawMsg.split('\n')[0].trim();
        const isModuleErr = err.code === 'MODULE_NOT_FOUND' || firstLine.includes("Cannot find module");
        const cleanMsg = isModuleErr
            ? "pg module not installed — install it with: npm install pg"
            : firstLine;
        console.log(`[PG] ❌ PostgreSQL connection failed: ${cleanMsg}`);
        console.log('[PG] Falling back to SQLite only');
        if (pool) { await pool.end().catch(() => {}); }
        pool = null;
        _ready = false;
    }
}

// ── Table setup ────────────────────────────────────────────────────────────

async function createTables() {
    const ddl = `
        -- Bot-wide settings (mirrors SQLite bot_configs)
        CREATE TABLE IF NOT EXISTS bot_configs (
            bot_id      TEXT    NOT NULL,
            key         TEXT    NOT NULL,
            value       TEXT,
            updated_at  TIMESTAMPTZ DEFAULT NOW(),
            PRIMARY KEY (bot_id, key)
        );

        -- Sudo (trusted admin) users
        CREATE TABLE IF NOT EXISTS sudoers (
            bot_id      TEXT    NOT NULL,
            phone       TEXT    NOT NULL,
            added_at    TIMESTAMPTZ DEFAULT NOW(),
            PRIMARY KEY (bot_id, phone)
        );

        -- Per-user warnings
        CREATE TABLE IF NOT EXISTS warnings (
            bot_id      TEXT    NOT NULL,
            chat_id     TEXT    NOT NULL,
            phone       TEXT    NOT NULL,
            count       INTEGER NOT NULL DEFAULT 0,
            updated_at  TIMESTAMPTZ DEFAULT NOW(),
            PRIMARY KEY (bot_id, chat_id, phone)
        );

        -- Group-level feature flags (antilink, antidelete, etc.)
        CREATE TABLE IF NOT EXISTS group_features (
            bot_id      TEXT    NOT NULL,
            chat_id     TEXT    NOT NULL,
            feature     TEXT    NOT NULL,
            enabled     BOOLEAN NOT NULL DEFAULT FALSE,
            updated_at  TIMESTAMPTZ DEFAULT NOW(),
            PRIMARY KEY (bot_id, chat_id, feature)
        );

        -- LID → phone number mapping
        CREATE TABLE IF NOT EXISTS lid_map (
            lid         TEXT PRIMARY KEY,
            phone       TEXT NOT NULL,
            updated_at  TIMESTAMPTZ DEFAULT NOW()
        );

        -- General event / audit log
        CREATE TABLE IF NOT EXISTS bot_logs (
            id          BIGSERIAL PRIMARY KEY,
            bot_id      TEXT,
            event       TEXT        NOT NULL,
            detail      TEXT,
            created_at  TIMESTAMPTZ DEFAULT NOW()
        );
    `;

    await pool.query(ddl);

    // Confirm which tables were created — expose count for startup block
    const check = await pool.query(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
    );
    const names = check.rows.map(r => r.tablename).join(', ');
    _tableCount = check.rows.length;
    console.log(`[PG] 🗄️  Tables in DB: ${names || '(none — check Neon branch)'}`);
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Run a parameterised query against PostgreSQL.
 * Returns null (not an error) when PostgreSQL is disabled.
 *
 * @param {string} text   - SQL query with $1 … $N placeholders
 * @param {any[]}  params - parameter values
 * @returns {Promise<import('pg').QueryResult | null>}
 */
async function query(text, params = []) {
    if (!pool || !_ready) return null;
    try {
        return await pool.query(text, params);
    } catch (err) {
        console.log(`[PG] Query error: ${err.message}\n  SQL: ${text}`);
        return null;
    }
}

/**
 * Acquire a raw pg client for multi-statement transactions.
 * Always call client.release() when done.
 * Returns null when PostgreSQL is disabled.
 *
 * @returns {Promise<import('pg').PoolClient | null>}
 */
async function getClient() {
    if (!pool || !_ready) return null;
    try {
        return await pool.connect();
    } catch (err) {
        console.log(`[PG] getClient error: ${err.message}`);
        return null;
    }
}

/**
 * Live round-trip check against the configured PostgreSQL server.
 * Unlike `isReady` (a cached flag set at boot), this actually issues a
 * query right now, so it reflects the DB's *current* reachability.
 *
 * @returns {Promise<{ok: boolean, latencyMs?: number, error?: string}>}
 */
async function ping() {
    if (!pool) return { ok: false, error: 'DATABASE_URL not set / PostgreSQL disabled' };
    const start = Date.now();
    try {
        await pool.query('SELECT 1');
        return { ok: true, latencyMs: Date.now() - start };
    } catch (err) {
        return { ok: false, error: err.message || String(err) };
    }
}

/**
 * Gracefully close the connection pool.
 * Called on process exit.
 */
async function close() {
    if (pool) {
        await pool.end().catch(() => {});
        pool   = null;
        _ready = false;
    }
}

// ── Start ──────────────────────────────────────────────────────────────────

// Boot immediately — module is loaded once at startup
init().catch(() => {});

// Clean shutdown
process.on('exit',    () => { close(); });
process.on('SIGTERM', () => { close(); });

// ── Exports ────────────────────────────────────────────────────────────────

export default {
    /** true only after a successful connection + table setup */
    get isReady() { return _ready; },

    /** Number of tables confirmed in the public schema at startup */
    get tableCount() { return _tableCount; },

    /** Run a parameterised SQL query. Returns null if PG is disabled. */
    query,

    /** Live round-trip check (SELECT 1) against the current connection. */
    ping,

    /** Get a raw pool client for transactions. Returns null if PG is disabled. */
    getClient,

    /** Close the pool gracefully */
    close,

    /** The raw pg Pool — use only if you need low-level access */
    get pool() { return pool; },
};
