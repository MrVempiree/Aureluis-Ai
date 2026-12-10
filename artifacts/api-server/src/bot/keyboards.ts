import type { InlineKeyboardMarkup } from "node-telegram-bot-api";
import type { AIProvider } from "./ai.js";
import { E, btn } from "./emojis.js";

// ── Keyboards ────────────────────────────────────────────────────────────────

export const HELP_KEYBOARD: InlineKeyboardMarkup = {
  inline_keyboard: [
    [{ text: `All Commands — /help`, callback_data: "cmd_help" }],
  ],
};

// Main menu shown by the "cmd_start" callback. Every callback_data here is
// handled in the callback_query handler (buttonMap, cmd_help, cmd_clear).
export const MAIN_MENU_KEYBOARD: InlineKeyboardMarkup = {
  inline_keyboard: [
    [
      { text: `${E.terminal} Code Writer`, callback_data: "cmd_code" },
      { text: `${E.magnify} Malware Analyzer`, callback_data: "cmd_analyze" },
    ],
    [
      { text: `${E.eye} Phishing Detector`, callback_data: "cmd_phishing" },
      { text: `${E.globe} Website Scanner`, callback_data: "cmd_scan" },
    ],
    [
      { text: `All Commands — /help`, callback_data: "cmd_help" },
      { text: `${E.check} Clear History`, callback_data: "cmd_clear" },
    ],
  ],
};

export function providerBadge(provider: AIProvider): string {
  return ({
    openai: `${E.star} <i>OpenAI GPT-4o</i>`,
    groq:   `${E.lightning} <i>Groq Llama-3.3</i>`,
    gemini: `${E.sparkles} <i>Google Gemini 2.0</i>`,
    none:   `${E.warning} <i>No provider available</i>`,
  })[provider];
}

export { btn };
