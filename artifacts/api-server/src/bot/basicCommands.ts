import type TelegramBot from "node-telegram-bot-api";
import { START_MESSAGE, HELP_MESSAGE } from "./commands.js";
import { getProviderStatus, pingProviders } from "./ai.js";
import { getSession, setMode, clearSession, setLastBotMessage } from "./session.js";
import { trackUser } from "./admin.js";
import { HELP_KEYBOARD } from "./keyboards.js";
import { E } from "./emojis.js";
import type { BotContext } from "./reply.js";

// ── Basic (non-AI, non-admin) commands ──────────────────────────────────────
// /start, /help, /clear, /mode, /status, /ping, /continue — moved verbatim
// from bot/index.ts, in the same registration order.

export function registerBasicCommands(bot: TelegramBot, ctx: BotContext): void {
  // ── /start ────────────────────────────────────────────────────────────────

  bot.onText(/^\/start(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);
    await ctx.deleteLastBotMsg(chatId, userId);
    const sent = await bot.sendMessage(chatId, START_MESSAGE, {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    });
    setLastBotMessage(userId, sent.message_id);
  });

  // ── /help ─────────────────────────────────────────────────────────────────

  bot.onText(/^\/help(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    await ctx.deleteLastBotMsg(chatId, userId);
    const sent = await bot.sendMessage(chatId, HELP_MESSAGE, {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: HELP_KEYBOARD,
    });
    setLastBotMessage(userId, sent.message_id);
  });

  // ── /clear ────────────────────────────────────────────────────────────────

  bot.onText(/^\/clear(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    clearSession(userId);
    await ctx.sendReply(chatId, userId,
      `${E.check} Conversation cleared.\n\n${E.lightning} Send me anything to begin.`,
      HELP_KEYBOARD,
    );
  });

  // ── /mode ─────────────────────────────────────────────────────────────────

  bot.onText(/^\/mode(?:\s+(.+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    const arg = match?.[1]?.trim().toLowerCase();
    if (arg === "detailed" || arg === "concise") {
      setMode(userId, arg);
      const icon = arg === "detailed" ? E.brain : E.lightning;
      await ctx.sendReply(chatId, userId,
        `${icon} Mode set to <b>${arg}</b>.\n${arg === "concise" ? "Short, focused." : "Full technical responses."}`,
        HELP_KEYBOARD,
      );
    } else {
      const s = getSession(userId);
      await ctx.sendReply(chatId, userId,
        `${E.wrench} Current mode: <b>${s.mode}</b>\n\nUse /mode detailed or /mode concise`,
        HELP_KEYBOARD,
      );
    }
  });

  // ── /status — available to ALL users ─────────────────────────────────────

  bot.onText(/^\/status(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    const ps = getProviderStatus();
    const dot = (v: boolean) => v ? "🟢" : "🔴";
    const label = (v: boolean) => v ? "Configured" : "Not configured";
    const session = getSession(userId);
    await ctx.sendReply(chatId, userId,
      `${E.shield} <b>Aureluis-Ai — Provider Status</b>\n\n` +
      `<b>API Keys</b>\n` +
      `${dot(ps.gemini)} Gemini 2.0 Flash — ${label(ps.gemini)}\n` +
      `${dot(ps.groq)}   Groq Llama-3.3   — ${label(ps.groq)}\n` +
      `${dot(ps.openai)} OpenAI GPT-4o    — ${label(ps.openai)}\n\n` +
      `<b>Your Session</b>\n` +
      `• Mode: <code>${session.mode}</code>\n` +
      `• Messages in memory: <code>${session.messages.length}</code>\n\n` +
      `<i>Use /ping to run a live speed test on each provider.</i>`,
      HELP_KEYBOARD,
    );
  });

  // ── /ping — live test all providers, available to ALL users ──────────────

  bot.onText(/^\/ping(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;

    const waiting = await bot.sendMessage(chatId,
      `${E.lightning} <b>Pinging all AI providers...</b>\n<i>This takes 5–10 seconds.</i>`,
      { parse_mode: "HTML" },
    );

    const results = await pingProviders();

    const lines = results.map((r) => {
      if (!r.configured) return `🔴 <b>${r.name}</b> — Not configured`;
      if (r.ok)          return `🟢 <b>${r.name}</b> — Online · <code>${r.ms}ms</code>`;
      return `🟡 <b>${r.name}</b> — Error · <i>${r.error ?? "unknown"}</i>`;
    });

    const onlineCount = results.filter(r => r.ok).length;
    const summary = onlineCount === 0
      ? `❌ <b>No providers online</b> — check your API keys`
      : `✅ <b>${onlineCount}/${results.length} providers online</b>`;

    await bot.deleteMessage(chatId, waiting.message_id).catch(() => {});
    await ctx.sendReply(chatId, userId,
      `${E.lightning} <b>Aureluis-Ai — Live Ping Results</b>\n\n${lines.join("\n")}\n\n${summary}`,
      HELP_KEYBOARD,
    );
  });

  // ── /continue ─────────────────────────────────────────────────────────────

  bot.onText(/^\/continue(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (ctx.checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);
    await ctx.handleAI(chatId, userId, "Continue from exactly where you left off. Do not repeat anything already said — just continue the response.", undefined);
  });
}
