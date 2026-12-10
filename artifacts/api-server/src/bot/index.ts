import TelegramBot from "node-telegram-bot-api";
import { logger } from "../lib/logger.js";
import { COMMANDS } from "./commands.js";
import { BotContext } from "./reply.js";
import { registerAiCommands } from "./aiCommands.js";
import { registerBasicCommands } from "./basicCommands.js";
import { registerAdminCommands } from "./adminCommands.js";
import { registerCallbacks } from "./callbacks.js";
import { registerMessageHandlers } from "./messages.js";

// ── Bot startup ──────────────────────────────────────────────────────────────
// Thin wiring only. The work lives in focused modules:
//   keyboards.ts     — inline keyboards + provider badge
//   commandDefs.ts   — the 14 AI command definitions (pure data)
//   buttonMap.ts     — inline-button map (pure data)
//   reply.ts         — BotContext: send/reply/AI/access helpers
//   aiCommands.ts    — the 14 AI slash commands
//   basicCommands.ts — /start /help /clear /mode /status /ping /continue
//   adminCommands.ts — all admin-only commands
//   callbacks.ts     — inline-button (callback_query) handling
//   messages.ts      — document uploads + free-form messages
// Registration order is unchanged from the old monolithic index.ts.

export function startBot(): TelegramBot | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    logger.warn("TELEGRAM_BOT_TOKEN not set — bot will not start");
    return null;
  }

  const bot = new TelegramBot(token, {
    polling: { interval: 300, autoStart: true, params: { timeout: 10 } },
  });

  bot.setMyCommands(COMMANDS).catch((err) =>
    logger.error({ err }, "Failed to set bot commands"),
  );

  const ctx = new BotContext(bot);

  registerAiCommands(bot, ctx);
  registerBasicCommands(bot, ctx);
  registerAdminCommands(bot, ctx);
  registerCallbacks(bot, ctx);
  registerMessageHandlers(bot, ctx);

  // ── Error handling ────────────────────────────────────────────────────────

  bot.on("polling_error", (err) => logger.error({ err }, "Telegram polling error"));
  bot.on("error", (err) => logger.error({ err }, "Telegram bot error"));

  logger.info("Aureluis-Ai Telegram bot started (polling)");
  return bot;
}
