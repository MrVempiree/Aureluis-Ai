import { describe, it, expect } from "vitest";
import {
  HELP_KEYBOARD,
  MAIN_MENU_KEYBOARD,
  providerBadge,
} from "../keyboards.js";

describe("MAIN_MENU_KEYBOARD", () => {
  it("shows the four feature buttons with the right callback_data", () => {
    const rows = MAIN_MENU_KEYBOARD.inline_keyboard;
    const flat = rows.flat();
    const byData = new Map(flat.map((b) => [b.callback_data, b.text]));
    expect(byData.get("cmd_code")).toContain("Code Writer");
    expect(byData.get("cmd_analyze")).toContain("Malware Analyzer");
    expect(byData.get("cmd_phishing")).toContain("Phishing Detector");
    expect(byData.get("cmd_scan")).toContain("Website Scanner");
  });

  it("shows All Commands and Clear History on the last row", () => {
    const rows = MAIN_MENU_KEYBOARD.inline_keyboard;
    const lastRow = rows[rows.length - 1]!;
    expect(lastRow.map((b) => b.callback_data)).toEqual([
      "cmd_help",
      "cmd_clear",
    ]);
  });
});

describe("HELP_KEYBOARD", () => {
  it("is a single All Commands button", () => {
    expect(HELP_KEYBOARD.inline_keyboard).toHaveLength(1);
    expect(HELP_KEYBOARD.inline_keyboard[0]![0]!.callback_data).toBe(
      "cmd_help",
    );
  });
});

describe("providerBadge", () => {
  it("names OpenAI GPT-4o", () => {
    expect(providerBadge("openai")).toContain("OpenAI GPT-4o");
  });

  it("names Groq Llama-3.3", () => {
    expect(providerBadge("groq")).toContain("Groq Llama-3.3");
  });

  it("names Google Gemini 2.0", () => {
    expect(providerBadge("gemini")).toContain("Google Gemini 2.0");
  });

  it("says no provider is available for 'none'", () => {
    expect(providerBadge("none")).toContain("No provider available");
  });
});
