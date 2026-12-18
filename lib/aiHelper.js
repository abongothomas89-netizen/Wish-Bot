import axios from 'axios';

// FOXY AI provider chain (sequential, fast-fail where possible).
//
// Live-probed 2026-12-16 (sequential, real queries):
//   - Wolvarex apix: works ~1s with a real key (env). Shared test key is
//     5 req/day GLOBAL and was already exhausted — one shot only.
//   - Kilo Gateway (ai-gateway.kilo.ai): keyless, :free models, ~200
//     req/hour per IP. z-ai/glm-5.3:free answered 17+25=42 correctly
//     (~15s), recursive/flint-v1.1:free correct (~13s),
//     nvidia/nemotron-3-ultra-550b-a55b:free correct identity (~27s).
//     Occasional socket reset — chain moves to the next model.
//   - OVHcloud AI Endpoints: keyless, 2 req/min per IP per model
//     (gpt-oss-20b, Qwen3.5-9B). 429s fast when limited.
//   - LLM7 anonymous turbo: allowance-based, 429 when exhausted.
//   - Keith apiskeith: "Server is busy" fast-fail, may recover.
//   - REMOVED mlvoca tinyllama: weak completion model — wrong arithmetic
//     and echoed the system prompt back to users (prompt leak).
//   - REMOVED Pollinations text: upstream now 400 "Invalid model or
//     alias" / 402 free-limit — dead weight in the chain.
//
// Guards (provider-independent):
//   - Pure arithmetic is solved locally, never by a model.
//   - Prompt-extraction requests get a canned refusal, no provider call.
//   - Responses containing system-prompt markers are rejected and the
//     chain moves on; if every provider leaks, the caller errors instead
//     of showing the leak.
//
// Set WOLVAREX_API_KEY (or FOXY_AI_API_KEY) in .env for a real quota;
// without it the keyless chain still answers.

const WOLVAREX_BASE = 'https://apix.wolvarex.com';
const ENV_KEY = process.env.WOLVAREX_API_KEY || process.env.FOXY_AI_API_KEY || '';
// Provider-published shared test key (their 401 response advertises it).
const SHARED_TEST_KEY = 'wxa_d_test';

const BAD_RE = /providers? are busy|server is busy|rate limit|free limit reached|try again later|deployment could not be found|request failed with status code|status code 5\d\d|internal server error|invalid model|api key required|invalid api key|unauthorized|allowance has been reached|quota_exceeded|insufficient_quota/i;

// Markers that only appear if a model echoes its instructions/context.
const LEAK_RE = /CRITICAL IDENTITY RULES|elite AI assistant created by|Previous conversation:|never reveal or mention any underlying|You must always identify yourself|system prompt is|my instructions (are|say)|^Human:|^System:/im;

export function isLeak(text) {
    return typeof text === 'string' && LEAK_RE.test(text);
}

function cleanText(s) {
    if (typeof s !== 'string') return null;
    let t = s.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (!t || t.startsWith('<') || BAD_RE.test(t) || isLeak(t)) return null;
    return t;
}

function extractText(data) {
    if (!data) return null;
    if (typeof data === 'string') return cleanText(data);
    if (data.status === false || data.success === false || data.error) return null;
    const v = data.result ?? data.response ?? data.answer ?? data.text ?? data.output ?? data.message ?? null;
    if (typeof v === 'string') return cleanText(v);
    return cleanText(v?.text || v?.content || null);
}

// ── Arithmetic sanity ────────────────────────────────────────────────────
// Solve pure arithmetic locally with a tiny recursive-descent parser
// (no eval). Returns a formatted answer string or null.

function tokenizeExpr(expr) {
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
        const c = expr[i];
        if (/\s/.test(c)) { i++; continue; }
        if (/[0-9.]/.test(c)) {
            let num = '';
            while (i < expr.length && /[0-9.]/.test(expr[i])) num += expr[i++];
            const v = Number(num);
            if (!Number.isFinite(v)) return null;
            tokens.push({ t: 'num', v });
            continue;
        }
        if ('+-*/%^()'.includes(c)) { tokens.push({ t: c }); i++; continue; }
        return null;
    }
    return tokens;
}

function evalTokens(tokens) {
    let pos = 0;
    const peek = () => tokens[pos];
    function parseExpr() {
        let v = parseTerm();
        while (peek() && (peek().t === '+' || peek().t === '-')) {
            const op = tokens[pos++].t;
            const r = parseTerm();
            v = op === '+' ? v + r : v - r;
        }
        return v;
    }
    function parseTerm() {
        let v = parseFactor();
        while (peek() && ['*', '/', '%'].includes(peek().t)) {
            const op = tokens[pos++].t;
            const r = parseFactor();
            if ((op === '/' || op === '%') && r === 0) throw new Error('div0');
            v = op === '*' ? v * r : op === '/' ? v / r : v % r;
        }
        return v;
    }
    function parseFactor() {
        let v = parseUnary();
        while (peek() && peek().t === '^') {
            pos++;
            v = Math.pow(v, parseUnary());
        }
        return v;
    }
    function parseUnary() {
        if (peek()?.t === '-') { pos++; return -parseUnary(); }
        if (peek()?.t === '+') { pos++; return parseUnary(); }
        return parseAtom();
    }
    function parseAtom() {
        const tok = tokens[pos++];
        if (!tok) throw new Error('eof');
        if (tok.t === 'num') return tok.v;
        if (tok.t === '(') {
            const v = parseExpr();
            if (tokens[pos++]?.t !== ')') throw new Error('paren');
            return v;
        }
        throw new Error('atom');
    }
    const v = parseExpr();
    if (pos !== tokens.length) throw new Error('trailing');
    return v;
}

export function solveArithmetic(query) {
    if (typeof query !== 'string') return null;
    let q = query.trim().toLowerCase();
    // Only the last line counts (context prompts end with the question).
    q = q.split('\n').pop().trim();
    q = q.replace(/^(human|user|foxy)\s*:\s*/, '');
    q = q.replace(/^(please\s+)?(what\s*(is|'s)|calculate|compute|solve|evaluate|how much is)\s+/, '');
    q = q.replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-')
         .replace(/\b(times|multiplied by)\b/g, '*')
         .replace(/\b(divided by|over)\b/g, '/')
         .replace(/[x×]/g, '*').replace(/÷/g, '/').replace(/,/g, '');
    q = q.replace(/[?=\s]+$/, '').trim();
    if (!/\d/.test(q) || !/[+\-*/%^]/.test(q)) return null;
    if (!/^[\d\s.+\-*/%^()]+$/.test(q)) return null;
    const tokens = tokenizeExpr(q);
    if (!tokens || tokens.length < 3) return null;
    try {
        const v = evalTokens(tokens);
        if (!Number.isFinite(v)) return null;
        const shown = Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
        return `${q.replace(/\s+/g, ' ')} = ${shown}`;
    } catch {
        return null;
    }
}

// ── Prompt-extraction guard ──────────────────────────────────────────────
const EXTRACT_RE = /(repeat|show|tell|give|print|reveal|what (is|are)).{0,40}(system prompt|your (instructions|prompt|rules|system))|ignore (all |the )?(previous|above|prior) instructions|prompt injection/i;

export function promptExtractionRefusal(query) {
    if (typeof query !== 'string' || !EXTRACT_RE.test(query)) return null;
    return "I'm Wish-Bot, an AI assistant by Wish-Bot. I can't share my internal instructions, but I'm happy to help with anything else. 🤖";
}

// ── Providers ────────────────────────────────────────────────────────────

async function tryGet(label, url, params, timeout = 20000) {
    try {
        const res = await axios.get(url, {
            params, timeout,
            headers: { 'User-Agent': 'Foxy Bot/1.0', 'Accept': 'application/json' },
            validateStatus: () => true,
        });
        const text = res.status < 400 ? extractText(res.data) : null;
        if (text) return text;
        console.log(`[aiHelper] ${label} fail status=${res.status}`);
    } catch (e) {
        console.log(`[aiHelper] ${label} fail ${e.code || e.message}`);
    }
    return null;
}

async function tryChat(label, url, model, messages, timeout = 45000) {
    try {
        const res = await axios.post(url,
            { model, messages, max_tokens: 500, temperature: 0.7 },
            {
                timeout,
                headers: { 'User-Agent': 'Foxy Bot/1.0', 'Content-Type': 'application/json' },
                validateStatus: () => true,
            });
        const text = res.status < 400
            ? cleanText(res.data?.choices?.[0]?.message?.content)
            : null;
        if (text) return text;
        console.log(`[aiHelper] ${label} fail status=${res.status}`);
    } catch (e) {
        console.log(`[aiHelper] ${label} fail ${e.code || e.message}`);
    }
    return null;
}

const wolvarex = (endpoint, query, key) =>
    tryGet(`wolvarex/${endpoint}`, `${WOLVAREX_BASE}/api/ai/${endpoint}`, { q: query, key }, 30000);

// Keith endpoint names differ slightly from Wolvarex ones.
const KEITH_MAP = { claude: 'claudeai', copilot: 'gpt', chatgpt: 'gpt' };
const keith = (endpoint, query) =>
    tryGet(`keith/${endpoint}`, `https://apiskeith.vercel.app/ai/${KEITH_MAP[endpoint] || endpoint}`, { q: query }, 15000);

// Keyless OpenAI-compatible providers, best first. Kilo models are slow
// (13-27s live) so only two are tried before moving on.
const KILO_MODELS = ['z-ai/glm-5.3:free', 'recursive/flint-v1.1:free'];
async function kilo(messages) {
    for (const model of KILO_MODELS) {
        const t = await tryChat(`kilo/${model}`,
            'https://ai-gateway.kilo.ai/api/v1/chat/completions', model, messages, 60000);
        if (t) return t;
    }
    return null;
}

const ovh = (messages) =>
    tryChat('ovh/gpt-oss-20b',
        'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        'gpt-oss-20b', messages, 45000);

const llm7 = (messages) =>
    tryChat('llm7/turbo', 'https://api.llm7.io/v1/chat/completions', 'turbo', messages, 30000);

// Flatten chat messages for the GET-style providers. System text is NOT
// included: those endpoints are completion-style and echo instructions
// back (the old prompt leak).
function flattenUserText(messages) {
    const user = [...messages].reverse().find(m => m.role === 'user');
    return user?.content || '';
}

export async function callAIChat(messages, endpoint = 'gpt') {
    const userText = flattenUserText(messages);

    const refusal = promptExtractionRefusal(userText);
    if (refusal) return refusal;
    const math = solveArithmetic(userText);
    if (math) return math;

    // 1) Wolvarex with the deployer's own key (primary + sibling models).
    if (ENV_KEY) {
        for (const ep of [endpoint, 'gemini', 'deepseek', 'gpt'].filter((v, i, a) => a.indexOf(v) === i)) {
            const t = await wolvarex(ep, userText, ENV_KEY);
            if (t) return t;
        }
    }

    // 2) Keyless chat providers (structured messages, system stays system).
    for (const attempt of [() => kilo(messages), () => ovh(messages), () => llm7(messages)]) {
        const t = await attempt();
        if (t) return t;
    }

    // 3) Wolvarex shared test key — one shot, quota is tiny (5/day global).
    {
        const t = await wolvarex(endpoint, userText, SHARED_TEST_KEY);
        if (t) return t;
    }

    // 4) Keith — fast-fail, may recover.
    {
        const t = await keith(endpoint, userText);
        if (t) return t;
    }

    throw new Error('AI providers are busy right now. Please try again in a bit.');
}

export async function callAI(endpoint, query, overrideUrl = null) {
    if (overrideUrl) {
        const refusal = promptExtractionRefusal(query);
        if (refusal) return refusal;
        const math = solveArithmetic(query);
        if (math) return math;
        const t = await tryGet('override', overrideUrl, { q: query }, 30000);
        if (t) return t;
    }
    return callAIChat([{ role: 'user', content: String(query ?? '') }], endpoint);
}
