import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { logger } from "../lib/logger.js";

interface UserSession {
  messages: ChatCompletionMessageParam[];
  mode: "detailed" | "concise";
  lastActive: number;
  lastBotMessageId?: number;
  lastUserMessageId?: number;
}

const sessions = new Map<number, UserSession>();
export const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

/** Hard cap on persisted sessions: the least-recently-active sessions are dropped first. */
export const MAX_SESSIONS = 1000;

/**
 * Where sessions are persisted.
 * - `SESSION_STORE_PATH` set: use that file.
 * - `SESSION_STORE_PATH=""` (empty): persistence disabled, memory only.
 * - unset: `data/sessions.json` under the working directory.
 * Read once at module load so tests can point it at a temp file per import.
 */
export function resolveSessionStorePath(): string | null {
  const raw = process.env.SESSION_STORE_PATH;
  if (raw !== undefined) {
    const trimmed = raw.trim();
    return trimmed === "" ? null : trimmed;
  }
  return join(process.cwd(), "data", "sessions.json");
}

const STORE_PATH = resolveSessionStorePath();

/** Pure expiry check, exported for tests: a session is stale when its last activity is older than the TTL. */
export function isSessionExpired(lastActive: number, now: number = Date.now()): boolean {
  return now - lastActive > SESSION_TTL_MS;
}

export function getSessionCount(): number {
  loadFromDisk();
  return sessions.size;
}

// ── Persistence ─────────────────────────────────────────────────────────────
// Sessions live in memory for speed and are mirrored to a JSON file so they
// survive a process restart. The file holds only conversation context (the
// last 40 messages, mode, activity timestamps) — no tokens or credentials.
// Writes are atomic (temp file + rename) so a crash mid-write never leaves
// a half-written store behind. A corrupt or malformed store is logged and
// ignored rather than crashing startup.

let loaded = false;

interface StoredSession {
  messages: ChatCompletionMessageParam[];
  mode: "detailed" | "concise";
  lastActive: number;
  lastBotMessageId?: number;
  lastUserMessageId?: number;
}

function isValidMessage(m: unknown): m is ChatCompletionMessageParam {
  if (typeof m !== "object" || m === null) return false;
  const msg = m as { role?: unknown; content?: unknown };
  return (
    (msg.role === "user" || msg.role === "assistant") &&
    typeof msg.content === "string"
  );
}

function parseStoredSession(value: unknown): StoredSession | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Partial<StoredSession>;
  if (!Array.isArray(v.messages) || !v.messages.every(isValidMessage)) return null;
  if (v.mode !== "detailed" && v.mode !== "concise") return null;
  if (typeof v.lastActive !== "number" || !Number.isFinite(v.lastActive)) return null;
  if (v.lastBotMessageId !== undefined && !Number.isSafeInteger(v.lastBotMessageId)) return null;
  if (v.lastUserMessageId !== undefined && !Number.isSafeInteger(v.lastUserMessageId)) return null;
  return {
    messages: v.messages.slice(-40),
    mode: v.mode,
    lastActive: v.lastActive,
    ...(v.lastBotMessageId !== undefined ? { lastBotMessageId: v.lastBotMessageId } : {}),
    ...(v.lastUserMessageId !== undefined ? { lastUserMessageId: v.lastUserMessageId } : {}),
  };
}

function loadFromDisk(): void {
  if (loaded || STORE_PATH === null) return;
  loaded = true;
  if (!existsSync(STORE_PATH)) return;
  try {
    const raw = readFileSync(STORE_PATH, "utf-8");
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      logger.warn({ storePath: STORE_PATH }, "Session store has unexpected shape — starting empty");
      return;
    }
    const now = Date.now();
    let skipped = 0;
    for (const [key, value] of Object.entries(parsed)) {
      const userId = Number(key);
      if (!Number.isSafeInteger(userId)) { skipped++; continue; }
      const session = parseStoredSession(value);
      if (!session) { skipped++; continue; }
      if (isSessionExpired(session.lastActive, now)) { skipped++; continue; }
      sessions.set(userId, session);
    }
    // Enforce the cap: keep the most recently active sessions.
    if (sessions.size > MAX_SESSIONS) {
      const sorted = [...sessions.entries()].sort((a, b) => b[1].lastActive - a[1].lastActive);
      sessions.clear();
      for (const [userId, session] of sorted.slice(0, MAX_SESSIONS)) {
        sessions.set(userId, session);
      }
    }
    if (skipped > 0) {
      logger.warn({ skipped, storePath: STORE_PATH }, "Skipped invalid or expired sessions while loading store");
    }
  } catch (err) {
    logger.warn({ err, storePath: STORE_PATH }, "Could not load session store — starting empty");
  }
}

function persistToDisk(): void {
  if (STORE_PATH === null) return;
  try {
    const dir = dirname(STORE_PATH);
    mkdirSync(dir, { recursive: true });
    const data: Record<string, StoredSession> = {};
    for (const [userId, session] of sessions) {
      data[String(userId)] = {
        messages: session.messages,
        mode: session.mode,
        lastActive: session.lastActive,
        ...(session.lastBotMessageId !== undefined ? { lastBotMessageId: session.lastBotMessageId } : {}),
        ...(session.lastUserMessageId !== undefined ? { lastUserMessageId: session.lastUserMessageId } : {}),
      };
    }
    const tmpPath = join(dir, `.sessions.${process.pid}.tmp`);
    writeFileSync(tmpPath, JSON.stringify(data), "utf-8");
    renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    logger.warn({ err, storePath: STORE_PATH }, "Could not persist sessions to disk");
  }
}

export function getSession(userId: number): UserSession {
  loadFromDisk();
  const existing = sessions.get(userId);
  if (existing) {
    existing.lastActive = Date.now();
    persistToDisk();
    return existing;
  }
  const session: UserSession = {
    messages: [],
    mode: "detailed",
    lastActive: Date.now(),
  };
  sessions.set(userId, session);
  persistToDisk();
  return session;
}

export function clearSession(userId: number): void {
  loadFromDisk();
  sessions.delete(userId);
  persistToDisk();
}

/**
 * Remove every active session (all users). Used by the admin-only /clearall
 * command. Returns the number of sessions removed. The on-disk store is
 * cleared as well, so a restart does not resurrect them.
 */
export function clearAllSessions(): number {
  loadFromDisk();
  const count = sessions.size;
  sessions.clear();
  persistToDisk();
  return count;
}

export function setMode(userId: number, mode: "detailed" | "concise"): void {
  const session = getSession(userId);
  session.mode = mode;
  persistToDisk();
}

export function setLastBotMessage(userId: number, messageId: number): void {
  const session = getSession(userId);
  session.lastBotMessageId = messageId;
  persistToDisk();
}

export function getLastBotMessageId(userId: number): number | undefined {
  loadFromDisk();
  return sessions.get(userId)?.lastBotMessageId;
}

export function addMessage(
  userId: number,
  role: "user" | "assistant",
  content: string,
): void {
  const session = getSession(userId);
  session.messages.push({ role, content });
  // Keep last 40 messages to avoid token overflow
  if (session.messages.length > 40) {
    session.messages = session.messages.slice(-40);
  }
  persistToDisk();
}

// Cleanup stale sessions every 30 minutes. unref() so the timer never holds
// the process open on its own (e.g. in tests).
setInterval(() => {
  loadFromDisk();
  const now = Date.now();
  let removed = 0;
  for (const [userId, session] of sessions.entries()) {
    if (isSessionExpired(session.lastActive, now)) {
      sessions.delete(userId);
      removed++;
    }
  }
  if (removed > 0) persistToDisk();
}, 30 * 60 * 1000).unref();
