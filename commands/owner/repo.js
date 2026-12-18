import axios from 'axios';
import { getBotName } from '../../lib/botname.js';
import moment from 'moment-timezone';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CHRISTMAS_IMAGE_URL = 'https://i.ibb.co/sv6xcxHB/e36f8e2be520.jpg';
const CHRISTMAS_IMAGE_LOCAL = path.join(__dirname, '../menus/media/file_000000009ff48208bb5b66c2a60bcd13.png');

function getConfiguredRepository() {
  const raw = (process.env.GITHUB_REPOSITORY || process.env.UPDATE_REPO || '').trim();
  if (!raw) return null;

  const normalized = raw
    .replace(/^git@github\.com:/i, '')
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/\.git\/?$/i, '')
    .replace(/\/+$/, '');
  const parts = normalized.split('/');
  if (parts.length !== 2 || parts.some(part => !part || /[\s?#:]/.test(part))) return null;

  const [owner, repo] = parts;
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

function isChristmasSeason() {
  return new Date().getMonth() === 11;
}

function getRepoImage() {
  if (isChristmasSeason()) {
    if (fs.existsSync(CHRISTMAS_IMAGE_LOCAL)) {
      try { return { type: 'buffer', data: fs.readFileSync(CHRISTMAS_IMAGE_LOCAL) }; } catch {}
    }
    return { type: 'url', url: CHRISTMAS_IMAGE_URL };
  }

  const dirs = [
    path.join(__dirname, '../menus/media'),
    path.join(__dirname, '../media'),
  ];
  for (const dir of dirs) {
    for (const ext of ['png', 'jpg']) {
      const imagePath = path.join(dir, `wishbot.${ext}`);
      if (fs.existsSync(imagePath)) {
        try { return { type: 'buffer', data: fs.readFileSync(imagePath) }; } catch {}
      }
    }
  }
  return null;
}

export default {
  name: 'repo',
  aliases: ['source', 'github'],
  description: 'Shows the configured bot GitHub repository',

  async execute(sock, m) {
    const jid = m.key.remoteJid;
    const sender = m.key.participant || m.key.remoteJid;
    const configured = getConfiguredRepository();
    if (!configured) {
      return sock.sendMessage(jid, {
        text: 'Repository is not configured. Set GITHUB_REPOSITORY to owner/repo or a GitHub URL.'
      }, { quoted: m });
    }

    const img = getRepoImage();
    const imagePayload = img?.type === 'buffer'
      ? { image: img.data }
      : img?.type === 'url'
        ? { image: { url: img.url } }
        : null;

    try {
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const headers = {
        'User-Agent': 'WISHBOT',
        'Accept': 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      };
      const { data } = await axios.get(
        `https://api.github.com/repos/${configured.owner}/${configured.repo}`,
        { timeout: 10000, headers }
      );

      const sizeKB = data.size;
      const sizeText = sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(2)} MB` : `${sizeKB} KB`;
      const txt =
        `🤖 *${getBotName()} Repository*\n\n` +
        `✧ *Name:* ${data.name || configured.repo}\n` +
        `✧ *Owner:* ${configured.owner}\n` +
        `✧ *Stars:* ${data.stargazers_count || 0} ⭐\n` +
        `✧ *Forks:* ${data.forks_count || 0} 🍴\n` +
        `✧ *Watchers:* ${data.watchers_count || 0} 👁️\n` +
        `✧ *Size:* ${sizeText}\n` +
        `✧ *Updated:* ${moment(data.updated_at).format('DD/MM/YYYY HH:mm')}\n` +
        `✧ *Repo:* ${configured.url}\n\n` +
        `_${data.description || 'A WISHBOT project'}_`;
      const payload = imagePayload ? { ...imagePayload, caption: txt, mentions: [sender] } : { text: txt, mentions: [sender] };
      await sock.sendMessage(jid, payload, { quoted: m });
      try { await sock.sendMessage(jid, { react: { text: '✅', key: m.key } }); } catch {}
    } catch {
      const txt =
        `🤖 *${getBotName()} Repository*\n\n` +
        `✧ *Repo:* ${configured.url}\n` +
        `✧ *Owner:* ${configured.owner}\n\n` +
        `Repository details are unavailable; check the configured repository and GitHub access.`;
      const payload = imagePayload ? { ...imagePayload, caption: txt, mentions: [sender] } : { text: txt, mentions: [sender] };
      await sock.sendMessage(jid, payload, { quoted: m });
      try { await sock.sendMessage(jid, { react: { text: '⚠️', key: m.key } }); } catch {}
    }
  },
};
