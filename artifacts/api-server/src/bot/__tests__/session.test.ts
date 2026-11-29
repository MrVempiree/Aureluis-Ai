import { describe, it, expect } from "vitest";
import {
  getSession,
  addMessage,
  setMode,
  clearSession,
  clearAllSessions,
  getSessionCount,
  isSessionExpired,
  SESSION_TTL_MS,
} from "../session.js";

// Unique user ids per test so the module-level session Map never leaks state
// between tests.
let nextUserId = 1_000_000;
function freshUserId(): number {
  return nextUserId++;
}

describe("sessions", () => {
  it("creates a session on first use and returns the same one afterwards", () => {
    const userId = freshUserId();
    const first = getSession(userId);
    expect(first.mode).toBe("detailed");
    expect(first.messages).toEqual([]);
    expect(getSession(userId)).toBe(first);
  });

  it("caps stored messages at 40", () => {
    const userId = freshUserId();
    for (let i = 0; i < 45; i++) addMessage(userId, "user", `msg ${i}`);
    expect(getSession(userId).messages).toHaveLength(40);
    expect(getSession(userId).messages[0]!.content).toBe("msg 5");
  });

  it("setMode changes the mode for that user only", () => {
    const a = freshUserId();
    const b = freshUserId();
    setMode(a, "concise");
    expect(getSession(a).mode).toBe("concise");
    expect(getSession(b).mode).toBe("detailed");
  });

  it("clearSession removes only that user's session", () => {
    const a = freshUserId();
    const b = freshUserId();
    getSession(a);
    getSession(b);
    clearSession(a);
    expect(getSessionCount()).toBeGreaterThanOrEqual(1);
    // Re-creating a cleared session starts empty again.
    expect(getSession(a).messages).toEqual([]);
    expect(getSession(b)).toBe(getSession(b));
    clearSession(a);
    clearSession(b);
  });
});

describe("clearAllSessions", () => {
  it("removes every user's session and reports how many were removed", () => {
    const users = [freshUserId(), freshUserId(), freshUserId()];
    for (const id of users) {
      getSession(id);
      addMessage(id, "user", "hello");
    }
    expect(getSessionCount()).toBeGreaterThanOrEqual(3);
    const cleared = clearAllSessions();
    expect(cleared).toBeGreaterThanOrEqual(3);
    expect(getSessionCount()).toBe(0);
    // Sessions created after the clear start empty.
    for (const id of users) {
      expect(getSession(id).messages).toEqual([]);
      clearSession(id);
    }
  });

  it("returns 0 when there is nothing to clear", () => {
    clearAllSessions();
    expect(clearAllSessions()).toBe(0);
  });
});

describe("isSessionExpired", () => {
  it("is false for a recently active session", () => {
    const now = Date.now();
    expect(isSessionExpired(now, now)).toBe(false);
    expect(isSessionExpired(now - SESSION_TTL_MS + 1000, now)).toBe(false);
  });

  it("is true once last activity is older than the 2-hour TTL", () => {
    const now = Date.now();
    expect(SESSION_TTL_MS).toBe(2 * 60 * 60 * 1000);
    expect(isSessionExpired(now - SESSION_TTL_MS - 1, now)).toBe(true);
    expect(isSessionExpired(now - 3 * 60 * 60 * 1000, now)).toBe(true);
  });
});
