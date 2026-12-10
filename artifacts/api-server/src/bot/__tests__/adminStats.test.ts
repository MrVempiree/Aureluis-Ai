import { describe, it, expect, vi, afterEach } from "vitest";

// admin.ts keeps users/logs in module state, so each case re-imports a
// fresh module with ADMIN_IDS set first (same pattern as admin.test.ts).
async function loadAdminWithIds(raw: string | undefined) {
  vi.resetModules();
  if (raw === undefined) delete process.env.ADMIN_IDS;
  else process.env.ADMIN_IDS = raw;
  return import("../admin.js");
}

afterEach(() => {
  vi.resetModules();
  delete process.env.ADMIN_IDS;
});

describe("getStats", () => {
  it("reflects tracked users, message counts and public mode", async () => {
    const admin = await loadAdminWithIds("111");
    admin.trackUser(201, "Alice", "alice");
    admin.trackUser(202, "Bob");
    admin.trackUser(201, "Alice", "alice");
    const stats = admin.getStats();
    expect(stats.totalUsers).toBe(2);
    expect(stats.totalMessages).toBe(3);
    expect(stats.activeUsers).toBe(2);
    expect(stats.bannedCount).toBe(0);
    expect(stats.publicMode).toBe(false);
    expect(stats.uptimeHours).toBeGreaterThanOrEqual(0);
  });
});

describe("getAllUsersDetailed", () => {
  it("lists tracked users with message counts and the banned flag", async () => {
    const admin = await loadAdminWithIds("111");
    admin.trackUser(201, "Alice", "alice");
    admin.trackUser(202, "Bob");
    admin.banUser(202);
    const users = admin.getAllUsersDetailed();
    expect(users).toHaveLength(2);
    const byId = new Map(users.map((u) => [u.id, u]));
    expect(byId.get(201)).toMatchObject({
      firstName: "Alice",
      username: "alice",
      messageCount: 1,
      banned: false,
    });
    expect(byId.get(202)).toMatchObject({ banned: true });
    expect(admin.getAllUserIds()).toEqual([201]);
  });
});

describe("conversation logs", () => {
  it("round-trips through logConversation, getUserLogs and getConversationLogs", async () => {
    const admin = await loadAdminWithIds("111");
    admin.logConversation(201, "q1", "a1", "gemini");
    admin.logConversation(201, "q2", "a2", "groq");
    admin.logConversation(202, "q3", "a3", "gemini");
    const mine = admin.getUserLogs(201);
    expect(mine).toHaveLength(2);
    expect(mine[0]!.question).toBe("q2"); // most recent first
    expect(mine[1]!.question).toBe("q1");
    const recent = admin.getConversationLogs(2);
    expect(recent).toHaveLength(2);
    expect(recent[0]!.question).toBe("q3");
    expect(admin.getConversationLogs()).toHaveLength(3);
    expect(admin.getUserLogs(999)).toEqual([]);
  });
});

describe("broadcast log", () => {
  it("returns the most recent broadcasts", async () => {
    const admin = await loadAdminWithIds("111");
    admin.logBroadcast("hello", 111);
    admin.logBroadcast("world", 111);
    const recent = admin.getRecentBroadcasts();
    expect(recent).toHaveLength(2);
    expect(recent[1]!.text).toBe("world");
    expect(recent[0]!.sentBy).toBe(111);
  });

  it("keeps only the last 50 broadcasts", async () => {
    const admin = await loadAdminWithIds("111");
    for (let i = 0; i < 55; i++) admin.logBroadcast(`msg ${i}`, 111);
    const recent = admin.getRecentBroadcasts();
    expect(recent).toHaveLength(5);
    expect(recent[4]!.text).toBe("msg 54");
  });
});
