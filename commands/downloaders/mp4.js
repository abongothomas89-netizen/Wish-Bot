// commands/downloaders/mp4.js — thin wrapper over shared lib/ytDownloader.js
import { createYtHandler } from '../../lib/ytDownloader.js';

export default {
  name: 'mp4',
  aliases: ['wolfmp4','wvideo','videodl','video'],
  description: 'Download MP4 (Wish-Bot API)',
  category: 'Downloader',
  usage: 'mp4 <url or video name>',
  execute: createYtHandler({ mode: 'video', document: false, label: 'MP4' }),
};
