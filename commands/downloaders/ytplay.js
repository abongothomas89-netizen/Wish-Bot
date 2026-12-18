// commands/downloaders/ytplay.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'ytplay',
  aliases: ['wolfplay', 'ytp'],
  description: 'Search and play audio (Wish-Bot API)',
  category: 'Downloader',
  execute: createYtHandler({ mode: 'audio', document: false, label: 'YTPLAY' }),
};
