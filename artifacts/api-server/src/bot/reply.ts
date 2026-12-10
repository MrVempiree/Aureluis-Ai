import TelegramBot from "node-telegram-bot-api";
import type {
  InlineKeyboardMarkup,
  Message,
  SendMessageParams,
} from "node-telegram-bot-api";
import { logger } from "../lib/logger.js";
import { askAI } from "./ai.js";
import { setLastBotMessage, getLastBotMessageId } from "./session.js";
import { formatForTelegram, splitMessage, stripHtml } from "./formatter.js";
import { E } from "./emojis.js";
import {
  isAdmin, isBanned, logConversation,
  isPublicMode,
} from "./admin.js";
import { extractCodeFiles, buildJsonBundle } from "./codeFiles.js";
import { HELP_KEYBOARD, providerBadge } from "./keyboards.js";

// ── Bot runtime context ──────────────────────────────────────────────────────
// Holds the Telegram client plus the per-user pending AI context set by
// inline buttons (consumed by the next free-form message / upload).
// Previously these were closures inside startBot() in bot/index.ts; moving
// them here is what lets the handlers live in their own modules without
// changing behaviour.

export class BotContext {
  readonly bot: TelegramBot;
  readonly pendingContext = new Map<number, string>();

  constructor(bot: TelegramBot) {
    this.bot = bot;
  }

  async sendTyping(chatId: number): Promise<void> {
    try { await this.bot.sendChatAction(chatId, "typing"); } catch (_) { /* ignore */ }
  }

  async tryDelete(chatId: number, messageId: number): Promise<void> {
    try { await this.bot.deleteMessage(chatId, messageId); } catch (_) { /* ignore */ }
  }

  async deleteLastBotMsg(chatId: number, userId: number): Promise<void> {
    const lastId = getLastBotMessageId(userId);
    if (lastId) await this.tryDelete(chatId, lastId);
  }

  async sendReply(
    chatId: number,
    userId: number,
    text: string,
    keyboard?: InlineKeyboardMarkup,
  ): Promise<void> {
    await this.deleteLastBotMsg(chatId, userId);
    const formatted = formatForTelegram(text);
    const chunks = splitMessage(formatted);
    let lastMsgId = 0;
    for (let i = 0; i < chunks.length; i++) {
      const opts: Omit<SendMessageParams, "chat_id" | "text"> = {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      };
      if (i === chunks.length - 1 && keyboard) opts.reply_markup = keyboard;
      let sent: Message;
      try {
        sent = await this.bot.sendMessage(chatId, chunks[i], opts);
      } catch (htmlErr: unknown) {
        // If Telegram rejects the HTML, fall back to plain text
        const e = htmlErr as { message?: string };
        if (e.message?.includes("can't parse entities") || e.message?.includes("Bad Request")) {
          const plainOpts: Omit<SendMessageParams, "chat_id" | "text"> = { link_preview_options: { is_disabled: true } };
          if (i === chunks.length - 1 && keyboard) plainOpts.reply_markup = keyboard;
          sent = await this.bot.sendMessage(chatId, stripHtml(chunks[i]), plainOpts);
        } else {
          throw htmlErr;
        }
      }
      lastMsgId = sent.message_id;
    }
    if (lastMsgId) setLastBotMessage(userId, lastMsgId);
  }

  async sendCodeFiles(chatId: number, userId: number, reply: string): Promise<void> {
    const files = extractCodeFiles(reply);
    if (files.length === 0) return;

    await this.bot.sendChatAction(chatId, "upload_document").catch(() => {});

    // Send each code file individually
    for (const f of files) {
      await this.bot.sendDocument(
        chatId,
        f.buffer,
        {
          caption: `${E.terminal} <code>${f.filename}</code>  ·  ${f.language.toUpperCase()}  ·  ${(f.buffer.byteLength / 1024).toFixed(1)} KB`,
          parse_mode: "HTML",
        },
        { filename: f.filename, contentType: "text/plain" },
      ).catch((err) => logger.warn({ err, filename: f.filename }, "Failed to send code file"));
    }

    // Send combined JSON bundle if more than one file, or always for structure
    const json = buildJsonBundle(files);
    await this.bot.sendDocument(
      chatId,
      json,
      {
        caption: `${E.diamond} <b>Aureluis-Ai Bundle</b> — ${files.length} file${files.length > 1 ? "s" : ""} · JSON`,
        parse_mode: "HTML",
        reply_markup: HELP_KEYBOARD,
      },
      { filename: "aureluis-ai_code.json", contentType: "application/json" },
    ).catch((err) => logger.warn({ err }, "Failed to send JSON bundle"));
  }

  async handleAI(
    chatId: number,
    userId: number,
    userText: string,
    contextPrefix?: string,
  ): Promise<void> {
    const typingInterval = setInterval(() => this.sendTyping(chatId), 4500);
    await this.sendTyping(chatId);
    try {
      const { reply, provider } = await askAI(userId, userText, contextPrefix);
      logConversation(userId, userText, reply, String(provider));
      clearInterval(typingInterval);
      const files = extractCodeFiles(reply);
      const footer = `\n\n──────────────\n${providerBadge(provider)}`;
      await this.sendReply(chatId, userId, reply + footer);
      if (files.length > 0) {
        await this.sendCodeFiles(chatId, userId, reply);
      }
    } catch (err) {
      clearInterval(typingInterval);
      logger.error({ err }, "AI request failed");
      await this.bot.sendMessage(chatId,
        `${E.warning} Error processing request. Please try again.`,
        { parse_mode: "HTML" },
      );
    }
  }

  /** Returns true (block) if user has no access. Admins always pass; public users pass only when public mode is ON. */
  checkAccess(userId: number, chatId: number): boolean {
    if (isAdmin(userId)) return false;
    if (isPublicMode()) {
      if (isBanned(userId)) {
        this.bot.sendMessage(chatId, `${E.ban} You are banned from this bot.`, { parse_mode: "HTML" }).catch(() => {});
        return true;
      }
      return false;
    }
    return true; // private mode — silently ignore
  }
}
