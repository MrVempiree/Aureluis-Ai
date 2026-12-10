import { describe, it, expect } from "vitest";
import { COMMAND_DEFS } from "../commandDefs.js";
import { canUseCommand } from "../commands.js";

const EXPECTED_COMMANDS = [
  "code",
  "hacktools",
  "findgroups",
  "scam",
  "leaks",
  "learn",
  "autoscript",
  "analyze",
  "scan",
  "phishing",
  "exploit",
  "obfuscate",
  "ctf",
  "resources",
];

describe("COMMAND_DEFS", () => {
  it("defines exactly the 14 AI commands", () => {
    expect(COMMAND_DEFS.map((d) => d.command).sort()).toEqual(
      [...EXPECTED_COMMANDS].sort(),
    );
  });

  it("gives every command a regex, a non-empty hint and a non-empty context", () => {
    for (const def of COMMAND_DEFS) {
      expect(def.regex).toBeInstanceOf(RegExp);
      expect(def.hint.length).toBeGreaterThan(0);
      expect(def.ctx.length).toBeGreaterThan(0);
    }
  });

  it("matches '/<command> <input>' and captures the input", () => {
    for (const def of COMMAND_DEFS) {
      const match = `/${def.command} hello world`.match(def.regex);
      expect(match).not.toBeNull();
      expect(match![1]).toBe("hello world");
    }
  });

  it("also matches the bare command with no input", () => {
    for (const def of COMMAND_DEFS) {
      expect(`/${def.command}`.match(def.regex)).not.toBeNull();
    }
  });

  it("keeps the owner-only commands in the list, gated by canUseCommand", () => {
    const names = new Set(COMMAND_DEFS.map((d) => d.command));
    expect(names.has("exploit")).toBe(true);
    expect(names.has("hacktools")).toBe(true);
    expect(canUseCommand("exploit", false)).toBe(false);
    expect(canUseCommand("hacktools", false)).toBe(false);
    expect(canUseCommand("exploit", true)).toBe(true);
  });
});
