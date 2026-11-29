import { describe, it, expect, vi, afterEach } from "vitest";

// admin.ts reads ADMIN_IDS from the environment once, at module load, so each
// case re-imports a fresh module with the env var set first.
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

describe("isAdmin", () => {
  it("recognises ids listed in ADMIN_IDS", async () => {
    const admin = await loadAdminWithIds("111,222");
    expect(admin.isAdmin(111)).toBe(true);
    expect(admin.isAdmin(222)).toBe(true);
    expect(admin.isAdmin(333)).toBe(false);
  });

  it("fails closed: nobody is admin when ADMIN_IDS is unset or empty", async () => {
    const unset = await loadAdminWithIds(undefined);
    expect(unset.isAdmin(111)).toBe(false);
    const empty = await loadAdminWithIds("");
    expect(empty.isAdmin(111)).toBe(false);
  });

  it("ignores non-numeric entries and tolerates whitespace", async () => {
    const admin = await loadAdminWithIds(" 111 , not-a-number, 222 ");
    expect(admin.isAdmin(111)).toBe(true);
    expect(admin.isAdmin(222)).toBe(true);
    expect(admin.isAdmin(NaN)).toBe(false);
  });
});

describe("bans", () => {
  it("banUser refuses admins, bans others, and unbanUser reverses it", async () => {
    const admin = await loadAdminWithIds("111");
    expect(admin.banUser(111)).toBe(false); // admins cannot be banned
    expect(admin.isBanned(111)).toBe(false);

    expect(admin.banUser(999)).toBe(true);
    expect(admin.isBanned(999)).toBe(true);
    expect(admin.unbanUser(999)).toBe(true);
    expect(admin.isBanned(999)).toBe(false);
    expect(admin.unbanUser(999)).toBe(false); // already unbanned
  });

  it("getAllUserIds excludes banned users", async () => {
    const admin = await loadAdminWithIds("111");
    admin.trackUser(201);
    admin.trackUser(202);
    admin.banUser(202);
    expect(admin.getAllUserIds()).toContain(201);
    expect(admin.getAllUserIds()).not.toContain(202);
  });
});

describe("public mode", () => {
  it("is private by default and toggles explicitly", async () => {
    const admin = await loadAdminWithIds("111");
    expect(admin.isPublicMode()).toBe(false);
    admin.setPublicMode(true);
    expect(admin.isPublicMode()).toBe(true);
    admin.setPublicMode(false);
    expect(admin.isPublicMode()).toBe(false);
  });
});
