// commands/downloaders/mp3.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'mp3',
  aliases: ['wolfaudio', 'waudio'],
  description: 'Download MP3 audio (Wish-Bot API)',
  category: 'Downloader',
  usage: 'mp3 <url or song name>',
  execute: createYtHandler({ mode: 'audio', document: false, label: 'MP3' }),
};
