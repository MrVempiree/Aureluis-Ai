import { describe, it, expect } from "vitest";
import { BUTTON_MAP } from "../buttonMap.js";
import { COMMAND_DEFS } from "../commandDefs.js";
import { MAIN_MENU_KEYBOARD } from "../keyboards.js";
import { canUseCommand } from "../commands.js";

describe("BUTTON_MAP", () => {
  it("covers exactly the 14 AI commands", () => {
    const fromDefs = new Set(
      COMMAND_DEFS.map((d) => `cmd_${d.command}`),
    );
    expect(new Set(Object.keys(BUTTON_MAP))).toEqual(fromDefs);
  });

  it("gives every button a non-empty hint and context", () => {
    for (const [key, entry] of Object.entries(BUTTON_MAP)) {
      expect(entry.hint.length, key).toBeGreaterThan(0);
      expect(entry.ctx.length, key).toBeGreaterThan(0);
    }
  });

  it("contains the four main-menu feature buttons, but not cmd_help/cmd_clear", () => {
    const menuData = MAIN_MENU_KEYBOARD.inline_keyboard
      .flat()
      .map((b) => b.callback_data);
    for (const data of ["cmd_code", "cmd_analyze", "cmd_phishing", "cmd_scan"]) {
      expect(menuData).toContain(data);
      expect(BUTTON_MAP[data]).toBeDefined();
    }
    // cmd_help and cmd_clear are handled by their own branches, not the map.
    expect(BUTTON_MAP["cmd_help"]).toBeUndefined();
    expect(BUTTON_MAP["cmd_clear"]).toBeUndefined();
  });

  it("keeps the owner-only buttons gated by canUseCommand", () => {
    expect(BUTTON_MAP["cmd_exploit"]).toBeDefined();
    expect(BUTTON_MAP["cmd_hacktools"]).toBeDefined();
    expect(canUseCommand("exploit", false)).toBe(false);
    expect(canUseCommand("hacktools", false)).toBe(false);
    expect(canUseCommand("exploit", true)).toBe(true);
  });
});
