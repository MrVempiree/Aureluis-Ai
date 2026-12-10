import type TelegramBot from "node-telegram-bot-api";
import { ADMIN_HELP_MESSAGE } from "./commands.js";
import {
  isAdmin, getStats, getAllUsersDetailed, getConversationLogs, getUserLogs,
  banUser, unbanUser, getAllUserIds, logBroadcast, setPublicMode,
} from "./admin.js";
import { clearAllSessions } from "./session.js";
import { HELP_KEYBOARD } from "./keyboards.js";
import { E } from "./emojis.js";
import type { BotContext } from "./reply.js";

// ── Admin commands ─────────────────────────────────────────────────────────
// All admin-only handlers, moved verbatim from bot/index.ts in the same
// registration order. Every handler checks isAdmin first.

export function registerAdminCommands(bot: TelegramBot, ctx: BotContext): void {
  bot.onText(/^\/adminhelp(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    await ctx.sendReply(chatId, userId, ADMIN_HELP_MESSAGE, HELP_KEYBOARD);
  });

  bot.onText(/^\/stats(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const s = getStats();
    await ctx.sendReply(chatId, userId,
      `${E.stats} <b>Bot Statistics</b>\n\n${E.chart} <b>Users</b>\n• Total: <code>${s.totalUsers}</code>\n• Active (1h): <code>${s.activeUsers}</code>\n• Banned: <code>${s.bannedCount}</code>\n\n${E.terminal} <b>Activity</b>\n• Messages processed: <code>${s.totalMessages}</code>\n• Uptime: <code>${s.uptimeHours}h</code>\n\n${s.publicMode ? E.greencircle : E.redcircle} <b>Access Mode:</b> ${s.publicMode ? "Public (all users)" : "Private (admin only)"}\n\n${E.lightning} <b>AI Engines Active</b>\n• OpenAI GPT-4o ${E.star}\n• Groq Llama-3.3 ${E.lightning}\n• Gemini 2.0 ${E.sparkles}`,
      HELP_KEYBOARD,
    );
  });

  bot.onText(/^\/users(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const allUsers = getAllUsersDetailed().slice(0, 30);
    if (allUsers.length === 0) {
      await bot.sendMessage(chatId, `${E.admin} No users yet.`, { parse_mode: "HTML" });
      return;
    }
    const lines = allUsers.map(u => {
      const name = u.firstName ? u.firstName + (u.username ? ` (@${u.username})` : ``) : (u.username ? `@${u.username}` : "Unknown");
      const ago  = Math.floor((Date.now() - u.lastSeen) / 60000);
      const when = ago < 60 ? `${ago}m ago` : `${Math.floor(ago/60)}h ago`;
      const ban  = u.banned ? " 🚫" : "";
      return `• <code>${u.id}</code> ${name}${ban}\n  💬 ${u.messageCount} msgs · last seen ${when}`;
    });
    await ctx.sendReply(chatId, userId,
      `${E.admin} <b>All Users (${allUsers.length})</b>\n\n${lines.join("\n\n")}\n\n<i>Use /userlog [id] to see their chat history.</i>`,
      HELP_KEYBOARD,
    );
  });

  bot.onText(/^\/logs(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const logs = getConversationLogs(8);
    if (logs.length === 0) {
      await bot.sendMessage(chatId, `${E.admin} No conversations logged yet.`, { parse_mode: "HTML" });
      return;
    }
    const entries = logs.map(l => {
      const name = l.firstName ?? l.username ?? `User`;
      const time = new Date(l.timestamp).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
      const q = l.question.slice(0, 80) + (l.question.length > 80 ? "…" : "");
      const a = l.answer.slice(0, 100) + (l.answer.length > 100 ? "…" : "");
      return `👤 <b>${name}</b> (<code>${l.userId}</code>) · ${time} · <i>${l.provider}</i>\n❓ ${q}\n🤖 ${a}`;
    });
    await ctx.sendReply(chatId, userId,
      `${E.admin} <b>Recent Conversations</b>\n\n${entries.join("\n\n─────\n\n")}`,
      HELP_KEYBOARD,
    );
  });

  bot.onText(/^\/userlog(?:\s+(\d+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const targetId = parseInt(match?.[1] ?? "");
    if (isNaN(targetId)) {
      await bot.sendMessage(chatId, `${E.warning} Usage: /userlog <code>[userId]</code>\n\nGet user IDs from /users`, { parse_mode: "HTML" });
      return;
    }
    const logs = getUserLogs(targetId);
    if (logs.length === 0) {
      await bot.sendMessage(chatId, `${E.warning} No conversations found for <code>${targetId}</code>.`, { parse_mode: "HTML" });
      return;
    }
    const name = logs[0]?.firstName ?? logs[0]?.username ?? `User ${targetId}`;
    const entries = logs.map(l => {
      const time = new Date(l.timestamp).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
      const q = l.question.slice(0, 120) + (l.question.length > 120 ? "…" : "");
      const a = l.answer.slice(0, 150) + (l.answer.length > 150 ? "…" : "");
      return `🕐 ${time} · <i>${l.provider}</i>\n❓ ${q}\n🤖 ${a}`;
    });
    await ctx.sendReply(chatId, userId,
      `${E.admin} <b>Conversations: ${name}</b> (<code>${targetId}</code>)\n\n${entries.join("\n\n─────\n\n")}`,
      HELP_KEYBOARD,
    );
  });

  bot.onText(/^\/ban(?:\s+(\d+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const targetId = parseInt(match?.[1] ?? "");
    if (isNaN(targetId)) { await bot.sendMessage(chatId, `${E.warning} Usage: /ban <code>[userId]</code>`, { parse_mode: "HTML" }); return; }
    const ok = banUser(targetId);
    await bot.sendMessage(chatId, ok ? `${E.ban} User <code>${targetId}</code> banned.` : `${E.warning} Cannot ban <code>${targetId}</code>.`, { parse_mode: "HTML" });
  });

  bot.onText(/^\/unban(?:\s+(\d+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const targetId = parseInt(match?.[1] ?? "");
    if (isNaN(targetId)) { await bot.sendMessage(chatId, `${E.warning} Usage: /unban <code>[userId]</code>`, { parse_mode: "HTML" }); return; }
    const ok = unbanUser(targetId);
    await bot.sendMessage(chatId, ok ? `${E.check} User <code>${targetId}</code> unbanned.` : `${E.warning} User <code>${targetId}</code> was not banned.`, { parse_mode: "HTML" });
  });

  bot.onText(/^\/broadcast(?:\s+([\s\S]+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const text = match?.[1]?.trim();
    if (!text) { await bot.sendMessage(chatId, `${E.warning} Usage: /broadcast <code>[message]</code>`, { parse_mode: "HTML" }); return; }
    const ids = getAllUserIds();
    await bot.sendMessage(chatId, `${E.broadcast} Broadcasting to <b>${ids.length}</b> users...`, { parse_mode: "HTML" });
    let sent = 0, failed = 0;
    for (const uid of ids) {
      try {
        await bot.sendMessage(uid, `${E.satellite} <b>Aureluis-Ai Broadcast</b>\n\n${text}`, { parse_mode: "HTML" });
        sent++;
        await new Promise(r => setTimeout(r, 50));
      } catch (_) { failed++; }
    }
    logBroadcast(text, userId);
    await bot.sendMessage(chatId,
      `${E.check} Done. ${E.greencircle} Sent: <b>${sent}</b>  ${E.redcircle} Failed: <b>${failed}</b>`,
      { parse_mode: "HTML" },
    );
  });

  bot.onText(/^\/clearall(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const cleared = clearAllSessions();
    await bot.sendMessage(chatId, `${E.check} All sessions cleared. <b>${cleared}</b> active session(s) removed.`, { parse_mode: "HTML" });
  });

  bot.onText(/^\/addadmin(?:\s+(\d+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const targetId = parseInt(match?.[1] ?? "");
    if (isNaN(targetId)) { await bot.sendMessage(chatId, `${E.warning} Usage: /addadmin <code>[userId]</code>`, { parse_mode: "HTML" }); return; }
    const { ADMIN_IDS } = await import("./admin.js");
    ADMIN_IDS.add(targetId);
    await bot.sendMessage(chatId,
      `${E.admin} User <code>${targetId}</code> is now an <b>admin</b>.\n<i>Note: resets on bot restart — add to code for permanent access.</i>`,
      { parse_mode: "HTML" },
    );
  });

  bot.onText(/^\/boton(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    setPublicMode(true);
    await bot.sendMessage(chatId,
      `${E.greencircle} <b>Bot is now PUBLIC.</b>\n\nAll Telegram users can now access Aureluis-Ai.\nUse /botoff to restrict back to admin only.`,
      { parse_mode: "HTML" },
    );
  });

  bot.onText(/^\/botoff(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    setPublicMode(false);
    await bot.sendMessage(chatId,
      `${E.redcircle} <b>Bot is now PRIVATE.</b>\n\nOnly admins can access Aureluis-Ai.\nUse /boton to open it to all users.`,
      { parse_mode: "HTML" },
    );
  });
}
