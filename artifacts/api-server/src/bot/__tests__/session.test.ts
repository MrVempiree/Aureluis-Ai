import { describe, it, expect, vi, afterEach } from "vitest";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// session.ts resolves its store path from SESSION_STORE_PATH once, at module
// load, so each case re-imports a fresh module with the env var pointed at
// a throwaway temp file first (same pattern as admin.test.ts).
const tmpDirs: string[] = [];

function tmpStorePath(): string {
  const dir = mkdtempSync(join(tmpdir(), "aureluis-sessions-"));
  tmpDirs.push(dir);
  return join(dir, "sessions.json");
}

async function loadSessionModule(storePath: string | undefined) {
  vi.resetModules();
  if (storePath === undefined) delete process.env.SESSION_STORE_PATH;
  else process.env.SESSION_STORE_PATH = storePath;
  return import("../session.js");
}

afterEach(() => {
  vi.resetModules();
  delete process.env.SESSION_STORE_PATH;
  for (const dir of tmpDirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

// Unique user ids per test so the module-level session Map never leaks state
// between tests.
let nextUserId = 1_000_000;
function freshUserId(): number {
  return nextUserId++;
}

describe("sessions", () => {
  it("creates a session on first use and returns the same one afterwards", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    const userId = freshUserId();
    const first = mod.getSession(userId);
    expect(first.mode).toBe("detailed");
    expect(first.messages).toEqual([]);
    expect(mod.getSession(userId)).toBe(first);
  });

  it("caps stored messages at 40", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    const userId = freshUserId();
    for (let i = 0; i < 45; i++) mod.addMessage(userId, "user", `msg ${i}`);
    expect(mod.getSession(userId).messages).toHaveLength(40);
    expect(mod.getSession(userId).messages[0]!.content).toBe("msg 5");
  });

  it("setMode changes the mode for that user only", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    const a = freshUserId();
    const b = freshUserId();
    mod.setMode(a, "concise");
    expect(mod.getSession(a).mode).toBe("concise");
    expect(mod.getSession(b).mode).toBe("detailed");
  });

  it("clearSession removes only that user's session", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    const a = freshUserId();
    const b = freshUserId();
    mod.getSession(a);
    mod.getSession(b);
    mod.clearSession(a);
    expect(mod.getSessionCount()).toBe(1);
    // Re-creating a cleared session starts empty again.
    expect(mod.getSession(a).messages).toEqual([]);
    expect(mod.getSession(b)).toBe(mod.getSession(b));
    mod.clearSession(a);
    mod.clearSession(b);
  });
});

describe("clearAllSessions", () => {
  it("removes every user's session and reports how many were removed", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    const users = [freshUserId(), freshUserId(), freshUserId()];
    for (const id of users) {
      mod.getSession(id);
      mod.addMessage(id, "user", "hello");
    }
    expect(mod.getSessionCount()).toBe(3);
    const cleared = mod.clearAllSessions();
    expect(cleared).toBe(3);
    expect(mod.getSessionCount()).toBe(0);
    // Sessions created after the clear start empty.
    for (const id of users) {
      expect(mod.getSession(id).messages).toEqual([]);
      mod.clearSession(id);
    }
  });

  it("returns 0 when there is nothing to clear", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    mod.clearAllSessions();
    expect(mod.clearAllSessions()).toBe(0);
  });
});

describe("isSessionExpired", () => {
  it("is false for a recently active session", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    const now = Date.now();
    expect(mod.isSessionExpired(now, now)).toBe(false);
    expect(mod.isSessionExpired(now - mod.SESSION_TTL_MS + 1000, now)).toBe(
      false,
    );
  });

  it("is true once last activity is older than the 2-hour TTL", async () => {
    const mod = await loadSessionModule(tmpStorePath());
    const now = Date.now();
    expect(mod.SESSION_TTL_MS).toBe(2 * 60 * 60 * 1000);
    expect(mod.isSessionExpired(now - mod.SESSION_TTL_MS - 1, now)).toBe(true);
    expect(mod.isSessionExpired(now - 3 * 60 * 60 * 1000, now)).toBe(true);
  });
});

describe("file-based persistence", () => {
  it("restores messages, mode and last bot message across a restart (fresh module)", async () => {
    const storePath = tmpStorePath();
    const userId = freshUserId();

    const before = await loadSessionModule(storePath);
    before.addMessage(userId, "user", "hello");
    before.addMessage(userId, "assistant", "hi there");
    before.setMode(userId, "concise");
    before.setLastBotMessage(userId, 4242);
    expect(existsSync(storePath)).toBe(true);

    // Simulate a restart: a brand-new module instance reads the same file.
    const after = await loadSessionModule(storePath);
    const restored = after.getSession(userId);
    expect(restored.mode).toBe("concise");
    expect(restored.messages).toEqual([
      { role: "user", content: "hello" },
      { role: "assistant", content: "hi there" },
    ]);
    expect(after.getLastBotMessageId(userId)).toBe(4242);
  });

  it("persists removals: clearSession and clearAllSessions survive a restart", async () => {
    const storePath = tmpStorePath();
    const a = freshUserId();
    const b = freshUserId();

    const before = await loadSessionModule(storePath);
    before.getSession(a);
    before.getSession(b);
    before.clearSession(a);

    const mid = await loadSessionModule(storePath);
    expect(mid.getSessionCount()).toBe(1);
    mid.clearAllSessions();

    const after = await loadSessionModule(storePath);
    expect(after.getSessionCount()).toBe(0);
    expect(JSON.parse(readFileSync(storePath, "utf-8"))).toEqual({});
  });

  it("drops expired sessions on load and keeps fresh ones", async () => {
    const storePath = tmpStorePath();
    const freshId = freshUserId();
    const staleId = freshUserId();
    const now = Date.now();
    const TTL = 2 * 60 * 60 * 1000;
    writeFileSync(
      storePath,
      JSON.stringify({
        [freshId]: {
          messages: [{ role: "user", content: "fresh" }],
          mode: "detailed",
          lastActive: now,
        },
        [staleId]: {
          messages: [{ role: "user", content: "stale" }],
          mode: "detailed",
          lastActive: now - TTL - 1000,
        },
      }),
      "utf-8",
    );

    const reloaded = await loadSessionModule(storePath);
    expect(reloaded.getSessionCount()).toBe(1);
    expect(reloaded.getSession(freshId).messages).toEqual([
      { role: "user", content: "fresh" },
    ]);
  });

  it("starts empty — without throwing — when the store file is corrupt JSON", async () => {
    const storePath = tmpStorePath();
    writeFileSync(storePath, "{ this is not json", "utf-8");
    const mod = await loadSessionModule(storePath);
    expect(mod.getSessionCount()).toBe(0);
    // The bot keeps working: new sessions are created and persisted over it.
    const userId = freshUserId();
    mod.addMessage(userId, "user", "still works");
    expect(
      JSON.parse(readFileSync(storePath, "utf-8"))[String(userId)].messages,
    ).toEqual([{ role: "user", content: "still works" }]);
  });

  it("skips malformed entries on load instead of failing the whole store", async () => {
    const storePath = tmpStorePath();
    const goodId = freshUserId();
    const now = Date.now();
    writeFileSync(
      storePath,
      JSON.stringify({
        [goodId]: { messages: [], mode: "detailed", lastActive: now },
        "not-a-number": { messages: [], mode: "detailed", lastActive: now },
        "12345": {
          messages: [{ role: "system", content: "bad role" }],
          mode: "detailed",
          lastActive: now,
        },
        "12346": { messages: [], mode: "loud", lastActive: now },
        "12347": { messages: [], mode: "detailed", lastActive: "yesterday" },
        "12348": "just a string",
      }),
      "utf-8",
    );
    const mod = await loadSessionModule(storePath);
    expect(mod.getSessionCount()).toBe(1);
    expect(mod.getSession(goodId).messages).toEqual([]);
  });

  it("caps persisted sessions at MAX_SESSIONS, keeping the most recently active", async () => {
    const storePath = tmpStorePath();
    const now = Date.now();
    const entries: Record<string, unknown> = {};
    for (let i = 0; i < 1005; i++) {
      entries[String(2_000_000 + i)] = {
        messages: [],
        mode: "detailed",
        lastActive: now - i * 1000, // id 2000000 is newest, 2001004 oldest
      };
    }
    writeFileSync(storePath, JSON.stringify(entries), "utf-8");
    const mod = await loadSessionModule(storePath);
    expect(mod.getSessionCount()).toBe(mod.MAX_SESSIONS);
    // Touch one kept session to flush the loaded set back to disk, then
    // inspect which ids survived: the 1000 newest, not the 5 oldest.
    mod.getSession(2_000_999);
    const saved = JSON.parse(readFileSync(storePath, "utf-8")) as Record<
      string,
      unknown
    >;
    const keys = Object.keys(saved);
    expect(keys).toHaveLength(mod.MAX_SESSIONS);
    expect(keys).toContain("2000000");
    expect(keys).toContain("2000999");
    expect(keys).not.toContain("2001000");
    expect(keys).not.toContain("2001004");
  });

  it("writes nothing to disk when SESSION_STORE_PATH is empty (persistence off)", async () => {
    const storePath = tmpStorePath();
    const mod = await loadSessionModule("");
    const userId = freshUserId();
    mod.addMessage(userId, "user", "memory only");
    expect(mod.getSession(userId).messages).toHaveLength(1);
    expect(existsSync(storePath)).toBe(false);
  });
});
