import type TelegramBot from "node-telegram-bot-api";
import { trackUser } from "./admin.js";
import { readTelegramFile } from "./fileReader.js";
import { escapeHtml } from "./formatter.js";
import { HELP_KEYBOARD } from "./keyboards.js";
import { E } from "./emojis.js";
import type { BotContext } from "./reply.js";

// ── File/document upload + free-form message handlers ────────────────────────
// Moved verbatim from bot/index.ts, in the same registration order.

export function registerMessageHandlers(bot: TelegramBot, ctx: BotContext): void {
  // ── File/document upload handler ─────────────────────────────────────────

  bot.on("document", async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);

    const doc = msg.document;
    if (!doc) return;

    const caption = msg.caption?.trim() ?? "";
    const filename = doc.file_name ?? "file";

    await ctx.tryDelete(chatId, msg.message_id);
    await ctx.sendTyping(chatId);

    const ack = await bot.sendMessage(
      chatId,
      // escapeHtml: the filename is sender-controlled — never interpolate it
      // raw into an HTML message or it can inject markup/links.
      `${E.magnify} Reading <code>${escapeHtml(filename)}</code>…`,
      { parse_mode: "HTML" },
    );

    const fileContent = await readTelegramFile(bot, doc.file_id, doc.mime_type, filename);

    await ctx.tryDelete(chatId, ack.message_id);

    if (!fileContent) {
      await bot.sendMessage(
        chatId,
        `${E.warning} Could not read <code>${escapeHtml(filename)}</code>. Try pasting the content directly.`,
        { parse_mode: "HTML", reply_markup: HELP_KEYBOARD },
      );
      return;
    }

    // Combine file content + optional caption from the user
    const userPrompt = caption
      ? `${caption}\n\n${fileContent}`
      : `Analyze this file and help with it:\n\n${fileContent}`;

    const pendingCtx = ctx.pendingContext.get(userId);
    if (pendingCtx) ctx.pendingContext.delete(userId);

    await ctx.handleAI(chatId, userId, userPrompt, pendingCtx);
  });

  // ── Free-form message handler ─────────────────────────────────────────────

  bot.on("message", async (msg) => {
    if (!msg.text) return;
    if (msg.text.startsWith("/")) return;

    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);

    const text = msg.text.trim();
    if (!text) return;

    // Delete user message for clean UX (works only when bot has delete permissions)
    await ctx.tryDelete(chatId, msg.message_id);

    const pendingCtx = ctx.pendingContext.get(userId);
    if (pendingCtx) ctx.pendingContext.delete(userId);

    await ctx.handleAI(chatId, userId, text, pendingCtx);
  });
}
