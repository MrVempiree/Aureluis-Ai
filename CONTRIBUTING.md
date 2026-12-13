# Contributing to Aureluis-Ai

Thanks for your interest in improving Aureluis-Ai. This document covers how to get set up, what a good pull request looks like, and the few project-specific rules that matter.

---

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Before You Start](#before-you-start)
- [Fork and Clone](#fork-and-clone)
- [Install Dependencies](#install-dependencies)
- [Configure Your Environment](#configure-your-environment)
- [Development Workflow](#development-workflow)
- [Verifying Your Change](#verifying-your-change)
- [Submitting a Pull Request](#submitting-a-pull-request)
- [Project Conventions](#project-conventions)
- [Adding an AI Provider](#adding-an-ai-provider)
- [Reporting Security Issues](#reporting-security-issues)
- [Good First Issues](#good-first-issues)
- [Releases](#releases)

---

## Code of Conduct

Be respectful and constructive. This project is used by security researchers and learners; harassment, gatekeeping, and "you should already know this" responses are not tolerated. Assume good faith, give credit, and critique the code rather than the person.

Discussions about offensive tooling should stay within authorized, educational, and defensive framing.

---

## Before You Start

**Never commit real credentials.** If your change touches environment handling, use placeholder values like `your_api_key_here`. See [Security Practices](README.md#-security-practices) in the README.

**Keep the scope tight.** A focused pull request that does one thing is far easier to review and far more likely to be merged than a sweeping refactor.

---

## Fork and Clone

```bash
# 1. Fork the repository on GitHub (the "Fork" button, top right)

# 2. Clone your fork
git clone https://github.com/<your-username>/Aureluis-Ai.git
cd Aureluis-Ai

# 3. Add the upstream repository as a remote
git remote add upstream https://github.com/MrVempiree/Aureluis-Ai.git

# 4. Create a branch for your work
git checkout -b feature/short-description
```

Keep your branch up to date with upstream:

```bash
git fetch upstream
git rebase upstream/main
```

---

## Install Dependencies

**Requirements:** Node.js **24** (see `.node-version`) and pnpm **10.26.1**.

```bash
npm install -g pnpm@10.26.1
pnpm install --frozen-lockfile
```

The root `preinstall` script enforces pnpm and refuses to run under npm or yarn. On native Windows, `sh` is unavailable — use Git Bash or WSL, or run `pnpm install --ignore-scripts`.

> **Do not** update dependencies "just in case." `pnpm-lock.yaml` is pinned deliberately, and `pnpm-workspace.yaml` enforces a 24-hour minimum release age as a supply-chain defence. If you genuinely need a version bump, do it in a dedicated PR and say why.

---

## Configure Your Environment

```bash
cp .env.example .env
```

Fill in at minimum:

```bash
TELEGRAM_BOT_TOKEN=your_token_from_botfather
ADMIN_IDS=your_numeric_telegram_id
GEMINI_API_KEY=your_key    # or GROQ_API_KEY / OPENROUTER_API_KEY
PORT=8080
```

Your numeric Telegram ID is **not** your username — get it from [@userinfobot](https://telegram.me/userinfobot).

`.env` is git-ignored. Never force-add it.

---

## Development Workflow

```bash
# API server + Telegram bot (builds, then starts)
pnpm --filter @workspace/api-server run dev

# Tests (80, Vitest)
pnpm test

# Typecheck the whole workspace
pnpm run typecheck

# Build everything
pnpm run build
```

The bot uses long polling, so you can develop against real Telegram without a public URL or webhook. While iterating, you can avoid spamming the live bot by keeping public mode off — only `ADMIN_IDS` can reach a private-mode bot.

### Where things live

| Area | Path |
|------|------|
| Bot wiring (thin) | `artifacts/api-server/src/bot/index.ts` |
| Keyboards + provider badge | `artifacts/api-server/src/bot/keyboards.ts` |
| AI command definitions / registration | `artifacts/api-server/src/bot/commandDefs.ts`, `aiCommands.ts` |
| Basic commands (/start /help /status ...) | `artifacts/api-server/src/bot/basicCommands.ts` |
| Admin command handlers | `artifacts/api-server/src/bot/adminCommands.ts` |
| Inline buttons | `artifacts/api-server/src/bot/buttonMap.ts`, `callbacks.ts` |
| Reply/access helpers (BotContext) | `artifacts/api-server/src/bot/reply.ts` |
| Uploads + free-form messages | `artifacts/api-server/src/bot/messages.ts` |
| AI providers and fallback | `artifacts/api-server/src/bot/ai.ts` |
| System prompt | `artifacts/api-server/src/bot/systemPrompt.ts` |
| Command menu, welcome/help text | `artifacts/api-server/src/bot/commands.ts` |
| Admin config, user tracking, logs | `artifacts/api-server/src/bot/admin.ts` |
| Sessions | `artifacts/api-server/src/bot/session.ts` |
| Upload handling | `artifacts/api-server/src/bot/fileReader.ts` |
| Code extraction and bundling | `artifacts/api-server/src/bot/codeFiles.ts` |
| Markdown → Telegram HTML | `artifacts/api-server/src/bot/formatter.ts` |
| Express app and routes | `artifacts/api-server/src/app.ts`, `src/routes/` |
| OpenAPI contract | `lib/api-spec/openapi.yaml` |

---

## Verifying Your Change

```bash
pnpm run typecheck
pnpm run build
pnpm test
```

There is a Vitest suite for the bot (`artifacts/api-server/src/bot/__tests__/`, 80 tests (12 files)). Run it with `pnpm test` and keep it green; new bot helpers should ship with tests.

If you modify `lib/api-spec/openapi.yaml` or the generated API clients, regenerate them:

```bash
pnpm --filter @workspace/api-spec run codegen
```

If your change touches the OpenAPI contract, update `openapi.yaml` **and** the generated output together, and describe the contract change in your PR description.

---

## Submitting a Pull Request

```bash
git add <your changed files>
git diff --cached --check    # catch whitespace errors
git diff --cached --stat     # review what you're about to commit

git commit -m "Short imperative summary of the change"
git push origin feature/short-description
```

Then open a pull request against `main`.

### What a good PR description contains

- **What** changed and **why**.
- **How** you verified it (commands run and their results).
- **Terminal output / Telegram screenshots** for behaviour changes.
- **Breaking changes**, especially to environment variables or the API contract.
- Anything you deliberately did **not** do.

### Commit messages

Use the imperative mood: `Add Groq retry backoff`, not `Added` or `adds`. Keep the subject line under ~72 characters.

---

## Project Conventions

- **TypeScript everywhere**, `strict` mode. No `any` in new code without a comment explaining why.
- **2-space indentation**, double quotes, semicolons — matching the existing files.
- **ESM imports** with the `.js` extension in source (`import { logger } from "../lib/logger.js"`), since the API server bundles as ESM.
- **Relative imports inside a package**, `@workspace/*` imports across packages.
- **Keep internal package names** (`@workspace/api-server`, `@workspace/api-zod`, …) as they are. Renaming them is a breaking change with no functional benefit.
- **Comment the *why*, not the *what*.** The code should read clearly without comments restating it.
- **Do not rewrite the system prompt wholesale** in a drive-by change. It is a deliberate product decision, and a rewrite deserves its own PR with discussion.

### Naming

The product name is **Aureluis-Ai**. Use it consistently in source, user-facing strings, generated filenames, docs, and deployment configuration. Don't reintroduce older names, and don't rename third-party technologies or provider model identifiers.

---

## Adding an AI Provider

Providers are defined in `artifacts/api-server/src/bot/ai.ts`. A new provider needs:

1. A client initialized only when its API key is present.
2. A `try<Provider>()` function matching the existing ones, which throws on failure so the fallback loop advances.
3. An entry in the `providers` array in `askAI()` — **order matters**, since that array is the fallback chain.
4. A status flag in `getProviderStatus()` so `/status` reports it.
5. A ping entry in `pingProviders()` so `/ping` tests it.
6. A badge in `providerBadge()` in `bot/keyboards.ts` so replies show which provider answered.
7. A new environment variable in `.env.example`, documented in the README, and added to `render.yaml` as an optional secret.

---

## Reporting Security Issues

**Do not open a public issue for a vulnerability.**

Use GitHub's private vulnerability reporting via the **Security** tab of this repository. Full details, including what is in scope and how to handle sensitive evidence, are in [SECURITY.md](SECURITY.md).

If your change fixes a vulnerability, please describe the issue generically in the PR and disclose the specifics privately to the maintainers.

---

## Good First Issues

Looking for something to start on? These are all real, self-contained improvements:

- **Register admin commands with Telegram.** `setMyCommands` currently lists only public commands, so admin commands are undiscoverable in the Telegram UI.
- **Add persistent storage for bans, user records and logs.** Conversation sessions already persist to a local JSON file; bans, user records and conversation logs are still in-memory. Designing a real persistence layer for those would be a substantial but valuable contribution.

---

## Releases

Maintainer tags SemVer releases (v0.1.0 first). Update CHANGELOG.md
[Unreleased] in the same PR as any user-facing change; maintainer moves
it under the version heading when tagging. Root package.json version
matches the latest tag.

## Questions?

Open a discussion or an issue. If you want to propose a larger feature, open an issue first to agree on the approach before writing the code — it saves everyone time.

Happy hacking. 🛡️
