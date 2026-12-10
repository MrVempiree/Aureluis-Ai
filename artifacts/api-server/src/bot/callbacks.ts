import type TelegramBot from "node-telegram-bot-api";
import { START_MESSAGE, HELP_MESSAGE } from "./commands.js";
import { BUTTON_MAP } from "./buttonMap.js";
import { canUseCommand } from "./commands.js";
import { isAdmin } from "./admin.js";
import { clearSession, setMode, setLastBotMessage } from "./session.js";
import { HELP_KEYBOARD, MAIN_MENU_KEYBOARD } from "./keyboards.js";
import { E } from "./emojis.js";
import type { BotContext } from "./reply.js";

// ── Callback queries (inline buttons) ────────────────────────────────────────
// Moved verbatim from bot/index.ts, in the same order.

export function registerCallbacks(bot: TelegramBot, ctx: BotContext): void {
  bot.on("callback_query", async (query) => {
    const chatId = query.message?.chat.id;
    const userId = query.from.id;
    const msgId = query.message?.message_id;
    if (!chatId) return;
    await bot.answerCallbackQuery(query.id).catch(() => {});
    if (ctx.checkAccess(userId, chatId)) return;

    const data = query.data ?? "";

    if (data === "cmd_start") {
      if (msgId) await ctx.tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId, START_MESSAGE, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: MAIN_MENU_KEYBOARD,
      });
      setLastBotMessage(userId, sent.message_id);
      return;
    }

    if (data === "cmd_help") {
      if (msgId) await ctx.tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId, HELP_MESSAGE, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: HELP_KEYBOARD,
      });
      setLastBotMessage(userId, sent.message_id);
      return;
    }

    if (data === "cmd_clear") {
      clearSession(userId);
      if (msgId) await ctx.tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId,
        `${E.check} History cleared.\n\n${E.lightning} Send me anything to begin.`,
        { parse_mode: "HTML", reply_markup: HELP_KEYBOARD },
      );
      setLastBotMessage(userId, sent.message_id);
      return;
    }

    if (data === "mode_detailed" || data === "mode_concise") {
      const mode = data === "mode_detailed" ? "detailed" : "concise";
      setMode(userId, mode);
      if (msgId) await ctx.tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId,
        `${mode === "detailed" ? E.brain : E.lightning} Mode set to <b>${mode}</b>.`,
        { parse_mode: "HTML", reply_markup: HELP_KEYBOARD },
      );
      setLastBotMessage(userId, sent.message_id);
      return;
    }

    const entry = BUTTON_MAP[data];
    if (entry) {
      // Inline buttons mirror the slash commands, so the same owner-only
      // gate applies (cmd_exploit / cmd_hacktools are owner-only).
      const command = data.replace(/^cmd_/, "");
      if (!canUseCommand(command, isAdmin(userId))) {
        await bot.sendMessage(chatId,
          `${E.ban} This command is restricted to the bot owner.`,
          { parse_mode: "HTML" },
        ).catch(() => {});
        return;
      }
      if (msgId) await ctx.tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId, entry.hint, {
        parse_mode: "HTML",
        reply_markup: HELP_KEYBOARD,
      });
      setLastBotMessage(userId, sent.message_id);
      ctx.pendingContext.set(userId, entry.ctx);
    }
  });
}
