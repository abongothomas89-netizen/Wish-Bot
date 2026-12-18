# WISHBOT

WISHBOT is a self-contained Node.js WhatsApp bot project. It runs its local application entry point (`index.js`) and does not download the original remote ZIP at startup. The project is version **7.1.1** and requires Node.js 22.

## Install and run

```sh
npm install
npm start
```

The bot can use a QR/pairing login or restore credentials from `SESSION_ID`. For Heroku, use the included `Procfile` and set any deployment variables in Config Vars. `SESSION_ID` is optional when using QR/pairing login; do not put a live session value in this repository.

## Session format and security

The canonical session identifier is `OthuomaBOT:-` followed by a Base64-encoded JSON credentials object. The prefix is a format label, **not encryption**. The session JSON contains WhatsApp credentials and must be treated as a secret. The parser supports the new prefix (case-insensitively), older `FOXY-BOT:` and `WOLF-BOT:` prefixes, the older `FOXY-BOT;`/`WOLF-BOT;` delimiter, the earlier spaced Othuoma form, and raw JSON/Base64 for compatibility.

The WhatsApp auth state is persisted by `lib/authState.js` using the existing SQLite/file-store behavior and Baileys `BufferJSON` serialization. Session files, environment files, SQLite databases, and the `.session_id_hash` fingerprint are ignored by Git. The fingerprint is SHA-256; old first-64-character fingerprint files are upgraded in place without invalidating an unchanged session.

Set `SESSION_ID` as a deployment secret, not in source code, README content, shell history, or a committed `.env` file. The bot's pairing flow and reconnect behavior remain in the local application code.

## Configuration

Common deployment variables include:

- `SESSION_ID` — optional Base64 JSON session value using the canonical prefix above.
- `OWNER_NUMBER` — owner WhatsApp number in international format without `+`.
- `BOT_PREFIX` — command prefix; defaults to `.`.
- `BOT_NAME` — display name; defaults to `WISHBOT`.
- `DATABASE_URL` — optional PostgreSQL connection string; SQLite remains available.
- `GITHUB_REPOSITORY` — optional `owner/repo` or GitHub URL used by the `.repo` command.
- `GITHUB_TOKEN` — optional GitHub token for reading private-repository metadata; keep it in deployment secrets.
- API credentials for optional integrations should be supplied only as environment variables, including `WOLF_API_KEY`, `WOLVAREX_API_KEY`, `WOLVAREX_MUSIC_KEY`, `WORMGPT_API_KEY`, `PEXELS_API_KEY`, `FREEIMAGE_API_KEY`, `IMGBB_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, and `OMDB_API_KEY`. Never commit credential values.

## Updating the bot

The owner-only update command is retained, but the former external update gateway and embedded distribution key have been removed. It performs no automatic update at startup. If an owner deliberately uses the update command, configure `UPDATE_REPO` (and the appropriate GitHub token for a private repository) or `UPDATE_ZIP_URL`; otherwise the updater has no remote source and does not download code.

## Pairing and community

[Open the WISHBOT pairing page](https://othuoma123.pairsite.space)

- [WhatsApp group](https://chat.whatsapp.com/JUBpCKJhYXL4A1dHBxlnzr?s=cl&p=a&iam=2)
- [Othuoma Bot Soteck WhatsApp channel](https://whatsapp.com/channel/0029Vb9dWxU2ZjCuXrboQn0Y)

WhatsApp group/channel participation is user-controlled: people open the links and choose Join or Follow. The bot cannot silently join or follow on someone else's behalf.

## Testing

Run the dependency-free parser tests with `npm test`. The tests cover the canonical prefix, legacy formats, raw JSON/Base64 compatibility, and invalid input. They do not log into WhatsApp or establish a WhatsApp connection.
