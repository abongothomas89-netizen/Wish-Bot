import test from 'node:test';
import assert from 'node:assert/strict';
import { getSessionIdLabel, parseSessionId, SESSION_ID_PREFIX } from '../lib/sessionId.js';

const sample = { noiseKey: { type: 'Buffer', data: [1, 2, 3] }, registrationId: 42 };
const json = JSON.stringify(sample);
const encoded = Buffer.from(json, 'utf8').toString('base64');

test('parses the canonical OthuomaBOT prefix using its actual length', () => {
  assert.deepEqual(parseSessionId(`${SESSION_ID_PREFIX}${encoded}`), sample);
});

test('accepts lowercase spelling and the earlier spaced Othuoma format', () => {
  assert.deepEqual(parseSessionId(`othuomaBOT:-${encoded}`), sample);
  assert.deepEqual(parseSessionId(`OthuomaBOT :~${encoded}`), sample);
});

test('accepts legacy FOXY and WOLF Base64 prefixes, including optional tilde', () => {
  assert.deepEqual(parseSessionId(`FOXY-BOT:~${encoded}`), sample);
  assert.deepEqual(parseSessionId(`WOLF-BOT:${encoded}`), sample);
});

test('accepts the legacy semicolon delimiter documented in deployment metadata', () => {
  assert.deepEqual(parseSessionId(`FOXY-BOT;${encoded}`), sample);
});

test('accepts raw JSON and unprefixed Base64 JSON', () => {
  assert.deepEqual(parseSessionId(json), sample);
  assert.deepEqual(parseSessionId(encoded), sample);
});

test('returns safe session labels without exposing payload contents', () => {
  assert.equal(getSessionIdLabel(`${SESSION_ID_PREFIX}${encoded}`), 'OthuomaBOT');
  assert.equal(getSessionIdLabel(`WOLF-BOT:~${encoded}`), 'WOLF-BOT');
  assert.equal(getSessionIdLabel(''), 'N/A');
});

test('rejects empty, non-string, malformed, and non-object session data', () => {
  assert.throws(() => parseSessionId(''), /empty/);
  assert.throws(() => parseSessionId(null), /string/);
  assert.throws(() => parseSessionId(`${SESSION_ID_PREFIX}not-a-session`), /JSON credentials object/);
  assert.throws(() => parseSessionId(Buffer.from('[]').toString('base64')), /JSON credentials object/);
});
