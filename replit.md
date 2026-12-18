# Othuoma Bot - WhatsApp Bot

## Overview
Othuoma Bot is a WhatsApp bot designed to integrate AI capabilities, anime features, group management tools, and automation commands directly into WhatsApp. Built with Node.js and the Baileys library, its purpose is to serve as a versatile and intelligent assistant, enhancing user experience through advanced functionalities like AI-powered chat, media processing, and sophisticated group moderation.

For the full, detailed breakdown of every feature (antidelete, antiedit, button mode, Othuoma AI assistant, cPanel suite, logging system, performance optimizations, etc.), see **`docs/FEATURES.md`**. This file stays high-level.

## User Preferences
I prefer iterative development, with a focus on delivering functional, tested components.
When I ask for a feature, please propose a high-level design first.
Before making any significant changes to the codebase, please ask for my approval.
I prefer clear and concise explanations for complex technical concepts.
Do not make changes to files within the `node_modules` directory.
Always ensure that new features are accompanied by appropriate documentation.

## System Architecture
The bot runs on Node.js 20 (upgraded from 18 during import), using ESM modules. Its core logic in `index.js` manages WhatsApp connections and command routing. Commands are categorized in `commands/`, while configuration is handled by `settings.js` and `app.json`.

**Key Directories:**
*   `lib/`: Contains shared source modules.
*   `data/`: Stores the SQLite database (`bot.sqlite`) and `critical_backup.json`. Legacy JSON config files have been fully migrated to the DB.
*   `commands/`: Holds command handlers by category.
*   `docs/FEATURES.md`: Full feature reference (see above).

**Database**: Local SQLite via `better-sqlite3` (`lib/database.js`, `data/bot.sqlite`), zero-config, WAL mode, auto-saves every 30s + on exit. All bot settings live in the DB — no runtime JSON config files. Full details in `docs/FEATURES.md`.

**Notable subsystems** (full detail in `docs/FEATURES.md`): Antidelete/Antiedit, Othuoma AI assistant + 34+ AI model commands, Anti-ViewOnce, Bot Mode + Interactive Button Mode, Welcome/Goodbye, Anti-Spam/Anti-Bug/Anti-Link, Anti-Demote/Promote, Auto-Join/Follow, JARVIS Voice AI, Shazam, Sudo System, Dynamic Bot Name, Ephoto/PhotoFunia effects, Sports commands, Ethical Hacking suite, Disk Space Manager, cPanel (Pterodactyl) suite, custom console logging, and various performance/stability optimizations (memory caps, prepared-statement caching, startup flood protection).

**Downloaders**: `song`/`play`/`ytmp3`/`mp3` (audio) and `video`/`ytmp4`/`mp4`/`ytv` (video) use Raven (`lib/ravenApi.js`) as the primary source, falling back to existing Keith/XWolf/XCasper/yt-dlp/Cobalt chains. `tiktok` uses Raven's `tiktokdl3` endpoint first, then tikwm/tikmate/yt-dlp.

## External Dependencies
*   `@whiskeysockets/baileys`: WhatsApp Web API.
*   `axios`: HTTP requests.
*   `express`: Health check server.
*   `chalk`: Terminal output coloring.
*   `dotenv`: Environment variable loading.
*   `ffmpeg`: Media processing.
*   `mumaker`: Ephoto360 integration.
*   `gifted-btns`: Interactive WhatsApp button support for Baileys.
*   AudD, Keith Shazam, Ryzen Shazam APIs: Song identification.
*   GPT-5, Copilot, Claude, Grok, Blackbox, Google Bard, Perplexity APIs: AI chatbot.
*   Google TTS, StreamElements, VoiceRSS APIs: Text-to-speech.
*   NGL API: Anonymous messaging.
*   Raven (`ravenn.site`): Primary YouTube/TikTok downloader.
*   YouTube APIs (`apiskeith.top`): YouTube media handling (fallback).
*   xcasper Sports API (`apis.xcasper.space/api/sports`): Live scores, standings, fixtures, news.
*   xcasper PhotoFunia API (`apis.xcasper.space/api/photofunia/generate`): 154 image effects.
