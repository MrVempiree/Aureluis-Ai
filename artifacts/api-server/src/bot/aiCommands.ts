import type TelegramBot from "node-telegram-bot-api";
import { COMMAND_DEFS } from "./commandDefs.js";
import { canUseCommand } from "./commands.js";
import { isAdmin, trackUser } from "./admin.js";
import { HELP_KEYBOARD } from "./keyboards.js";
import { E } from "./emojis.js";
import type { BotContext } from "./reply.js";

// ── AI commands ──────────────────────────────────────────────────────────────
// Registers one onText handler per entry in COMMAND_DEFS. Moved verbatim
// from bot/index.ts: same regexes, same owner-only gate, same hint/AI flow.

export function registerAiCommands(bot: TelegramBot, ctx: BotContext): void {
  for (const { command, regex, hint, ctx: aiCtx } of COMMAND_DEFS) {
    bot.onText(regex, async (msg, match) => {
      const chatId = msg.chat.id;
      const userId = msg.from?.id ?? chatId;
      if (ctx.checkAccess(userId, chatId)) return;
      // Owner-only commands (/exploit, /hacktools) are denied for anyone
      // who is not in ADMIN_IDS — the feature stays available to the owner.
      if (!canUseCommand(command, isAdmin(userId))) {
        await bot.sendMessage(chatId,
          `${E.ban} This command is restricted to the bot owner.`,
          { parse_mode: "HTML" },
        ).catch(() => {});
        return;
      }
      trackUser(userId, msg.from?.first_name, msg.from?.username);
      const input = match?.[1]?.trim();
      if (!input) {
        await ctx.sendReply(chatId, userId, hint, HELP_KEYBOARD);
        return;
      }
      await ctx.handleAI(chatId, userId, input, aiCtx);
    });
  }
}
