import { describe, it, expect } from "vitest";
import {
  OWNER_ONLY_COMMANDS,
  isOwnerOnlyCommand,
  canUseCommand,
  COMMANDS,
} from "../commands.js";

describe("owner-only commands", () => {
  it("gates /exploit and /hacktools and nothing else", () => {
    expect(isOwnerOnlyCommand("exploit")).toBe(true);
    expect(isOwnerOnlyCommand("hacktools")).toBe(true);
    expect(OWNER_ONLY_COMMANDS.size).toBe(2);
    for (const name of [
      "code",
      "scan",
      "analyze",
      "learn",
      "ctf",
      "start",
      "help",
      "status",
      "ping",
      "clear",
      "mode",
    ]) {
      expect(isOwnerOnlyCommand(name)).toBe(false);
    }
  });

  it("canUseCommand denies owner-only commands to non-admins and allows them to admins", () => {
    expect(canUseCommand("exploit", false)).toBe(false);
    expect(canUseCommand("hacktools", false)).toBe(false);
    expect(canUseCommand("exploit", true)).toBe(true);
    expect(canUseCommand("hacktools", true)).toBe(true);
  });

  it("canUseCommand allows public commands to everyone", () => {
    for (const name of [
      "code",
      "scan",
      "analyze",
      "learn",
      "ctf",
      "start",
      "help",
    ]) {
      expect(canUseCommand(name, false)).toBe(true);
      expect(canUseCommand(name, true)).toBe(true);
    }
  });

  it("advertises the owner-only restriction in the command menu descriptions", () => {
    const byName = new Map(COMMANDS.map((c) => [c.command, c.description]));
    expect(byName.get("exploit")).toContain("owner only");
    expect(byName.get("hacktools")).toContain("owner only");
    expect(byName.get("code")).not.toContain("owner only");
  });
});
