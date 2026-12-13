# Changelog

All notable changes to Aureluis-Ai are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [Semantic Versioning](https://semver.org/) (pre-1.0:
minor = features, patch = fixes).

## [Unreleased]

## [0.1.0] - UNRELEASED (owner: set date when tagging)

First tagged release. Self-hosted Telegram AI assistant: multi-provider
fallback (Gemini → Groq → OpenRouter), code generation with per-file
downloads + JSON bundle, file-upload analysis, admin controls
(private-by-default, ban/unban, broadcast), defensive-security command set.
TypeScript pnpm monorepo, Node.js 24, Express 5 health endpoint,
Telegram long polling. Bring your own bot token and provider keys —
there is no hosted instance.

### Added
- 14 AI commands plus /start /help /clear /mode /status /ping /continue;
  owner-only gating for /exploit and /hacktools.
- Provider fallback with one retry on rate limit; /status and live /ping.
- Code-block extraction (40+ language tags) to Telegram documents +
  `aureluis-ai_code.json` bundle.
- Text/code upload analysis (512 KB cap, fence-sanitized); binary uploads
  surface metadata only.
- Session persistence to `data/sessions.json` (2 h TTL, 40-message cap,
  1,000-session cap; `SESSION_STORE_PATH` to relocate/disable).
- Admin commands: /stats /users /logs /userlog /ban /unban /broadcast
  /boton /botoff /clearall /addadmin (runtime-only).
- Vitest suite: 80 tests across 12 files; CI runs install + test +
  typecheck + build on push/PR to main.
- Docs: README, CONTRIBUTING, SECURITY, PRIVACY, DISCLAIMER, .env.example,
  Render blueprint (`render.yaml`).

### Changed
- Senior-review cleanup (PR #2, PR #3): `bot/index.ts` split from
  813 lines into 10 focused modules (keyboards, commandDefs, buttonMap,
  reply, aiCommands, basicCommands, adminCommands, callbacks, messages +
  thin wiring); test suite 56 → 80.

### Removed
- Replit scaffolding (.replit, .replitignore, artifact.toml, post-merge
  script) and the leftover mockup-sandbox preview app (75 files).
- Former lib/db Drizzle/PostgreSQL scaffolding (never imported).

### Known limitations
- No database: bans, user records and logs are in-memory, lost on restart.
- Long polling only, no webhooks; single public route GET /api/healthz.
- Admin commands not registered in Telegram command menu.
[0.1.0]: https://github.com/MrVempiree/Aureluis-Ai/releases/tag/v0.1.0
