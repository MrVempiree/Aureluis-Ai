import TelegramBot from "node-telegram-bot-api";
import type {
  InlineKeyboardMarkup,
  Message,
  SendMessageParams,
} from "node-telegram-bot-api";
import { logger } from "../lib/logger.js";
import { COMMANDS, START_MESSAGE, HELP_MESSAGE, ADMIN_HELP_MESSAGE, canUseCommand } from "./commands.js";
import { askAI, getProviderStatus, pingProviders, type AIProvider } from "./ai.js";
import {
  clearSession, clearAllSessions, setMode, getSession,
  setLastBotMessage, getLastBotMessageId,
} from "./session.js";
import { formatForTelegram, splitMessage, stripHtml, escapeHtml } from "./formatter.js";
import { E, btn } from "./emojis.js";
import {
  isAdmin, isBanned, trackUser, banUser, unbanUser,
  getStats, getAllUserIds, logBroadcast,
  isPublicMode, setPublicMode,
  logConversation, getUserLogs, getConversationLogs, getAllUsersDetailed,
} from "./admin.js";
import { extractCodeFiles, buildJsonBundle } from "./codeFiles.js";
import { readTelegramFile } from "./fileReader.js";

// ── Keyboards ────────────────────────────────────────────────────────────────

const HELP_KEYBOARD: InlineKeyboardMarkup = {
  inline_keyboard: [
    [{ text: `All Commands — /help`, callback_data: "cmd_help" }],
  ],
};

// Main menu shown by the "cmd_start" callback. Every callback_data here is
// handled in the callback_query handler below (buttonMap, cmd_help, cmd_clear).
const MAIN_MENU_KEYBOARD: InlineKeyboardMarkup = {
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

function providerBadge(provider: AIProvider): string {
  return ({
    openai: `${E.star} <i>OpenAI GPT-4o</i>`,
    groq:   `${E.lightning} <i>Groq Llama-3.3</i>`,
    gemini: `${E.sparkles} <i>Google Gemini 2.0</i>`,
    none:   `${E.warning} <i>No provider available</i>`,
  })[provider];
}

// ── Bot startup ──────────────────────────────────────────────────────────────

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

  const pendingContext = new Map<number, string>();

  // ── Helpers ──────────────────────────────────────────────────────────────

  async function sendTyping(chatId: number) {
    try { await bot.sendChatAction(chatId, "typing"); } catch (_) { /* ignore */ }
  }

  async function tryDelete(chatId: number, messageId: number) {
    try { await bot.deleteMessage(chatId, messageId); } catch (_) { /* ignore */ }
  }

  async function deleteLastBotMsg(chatId: number, userId: number) {
    const lastId = getLastBotMessageId(userId);
    if (lastId) await tryDelete(chatId, lastId);
  }

  async function sendReply(
    chatId: number,
    userId: number,
    text: string,
    keyboard?: InlineKeyboardMarkup,
  ): Promise<void> {
    await deleteLastBotMsg(chatId, userId);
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
        sent = await bot.sendMessage(chatId, chunks[i], opts);
      } catch (htmlErr: unknown) {
        // If Telegram rejects the HTML, fall back to plain text
        const e = htmlErr as { message?: string };
        if (e.message?.includes("can't parse entities") || e.message?.includes("Bad Request")) {
          const plainOpts: Omit<SendMessageParams, "chat_id" | "text"> = { link_preview_options: { is_disabled: true } };
          if (i === chunks.length - 1 && keyboard) plainOpts.reply_markup = keyboard;
          sent = await bot.sendMessage(chatId, stripHtml(chunks[i]), plainOpts);
        } else {
          throw htmlErr;
        }
      }
      lastMsgId = sent.message_id;
    }
    if (lastMsgId) setLastBotMessage(userId, lastMsgId);
  }

  async function sendCodeFiles(chatId: number, userId: number, reply: string): Promise<void> {
    const files = extractCodeFiles(reply);
    if (files.length === 0) return;

    await bot.sendChatAction(chatId, "upload_document").catch(() => {});

    // Send each code file individually
    for (const f of files) {
      await bot.sendDocument(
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
    await bot.sendDocument(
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

  async function handleAI(
    chatId: number,
    userId: number,
    userText: string,
    contextPrefix?: string,
  ): Promise<void> {
    const typingInterval = setInterval(() => sendTyping(chatId), 4500);
    await sendTyping(chatId);
    try {
      const { reply, provider } = await askAI(userId, userText, contextPrefix);
      logConversation(userId, userText, reply, String(provider));
      clearInterval(typingInterval);
      const files = extractCodeFiles(reply);
      const footer = `\n\n──────────────\n${providerBadge(provider)}`;
      await sendReply(chatId, userId, reply + footer);
      if (files.length > 0) {
        await sendCodeFiles(chatId, userId, reply);
      }
    } catch (err) {
      clearInterval(typingInterval);
      logger.error({ err }, "AI request failed");
      await bot.sendMessage(chatId,
        `${E.warning} Error processing request. Please try again.`,
        { parse_mode: "HTML" },
      );
    }
  }

  /** Returns true (block) if user has no access. Admins always pass; public users pass only when public mode is ON. */
  function checkAccess(userId: number, chatId: number): boolean {
    if (isAdmin(userId)) return false;
    if (isPublicMode()) {
      if (isBanned(userId)) {
        bot.sendMessage(chatId, `${E.ban} You are banned from this bot.`, { parse_mode: "HTML" }).catch(() => {});
        return true;
      }
      return false;
    }
    return true; // private mode — silently ignore
  }

  // ── All command definitions ───────────────────────────────────────────────
  // Each entry: regex, empty hint message, AI context prefix

  const cmdDefs: Array<{
    command: string;
    regex: RegExp;
    hint: string;
    ctx: string;
  }> = [
    {
      command: "code",
      regex: /^\/code(?:\s+([\s\S]+))?/,
      hint: `${E.terminal} <b>Code Writer — Any Language</b>\n\nExample:\n<code>/code Python port scanner for your own lab network</code>\n<code>/code Go log parser that flags suspicious requests</code>\n<code>/code Bash script to automate nmap scans of your own systems</code>`,
      ctx: `Write complete, production-quality code exactly as requested. Include all imports, full implementation, error handling, and comments explaining key parts. Never truncate — always provide the full working code.`,
    },
    {
      command: "hacktools",
      regex: /^\/hacktools(?:\s+([\s\S]+))?/,
      hint: `${E.wrench} <b>Defensive Tool Builder — Authorised Testing</b>\n\nExample:\n<code>/hacktools Python port scanner for my own lab</code>\n<code>/hacktools SQLi detection script for my own app</code>\n<code>/hacktools TLS configuration checker</code>`,
      ctx: `Build a complete, professional-grade defensive or authorised-testing tool for systems the user owns or is authorised to test. Provide full working source code with: all imports, argument parsing (argparse/click), error handling, threading where appropriate, usage examples, and comments. State the authorisation requirement. Never build malware, credential harvesters, or attack payloads.`,
    },
    {
      command: "findgroups",
      regex: /^\/findgroups(?:\s+([\s\S]+))?/,
      hint: `${E.globe} <b>Security Communities & Resources Finder</b>\n\nExample:\n<code>/findgroups threat intel communities for defenders</code>\n<code>/findgroups public bug bounty resources</code>\n<code>/findgroups OSINT tools for defenders</code>`,
      ctx: `Provide detailed intelligence on legitimate, public security communities, forums, and resources relevant to the topic: names, what they offer, and how defenders use them. Point only to public sources (vendor blogs, NVD, bug bounty platforms, CTF communities). Do not provide access instructions for underground markets or illicit channels.`,
    },
    {
      command: "scam",
      regex: /^\/scam(?:\s+([\s\S]+))?/,
      hint: `${E.radioactive} <b>Scam Awareness — Spot the Red Flags</b>\n\nExample:\n<code>/scam I got a message about a crypto investment doubling my money</code>\n<code>/scam Tech support called saying my PC is infected</code>\n<code>/scam Job offer asking me to pay a fee upfront</code>`,
      ctx: `Help the user recognise a scam and protect themselves. Explain the red flags in the message, the psychological tactics used (urgency, fear, authority, social proof), what to do next (stop engaging, preserve evidence, report), and how to verify through official channels. Never write a usable scam script or template.`,
    },
    {
      command: "leaks",
      regex: /^\/leaks(?:\s+([\s\S]+))?/,
      hint: `${E.magnify} <b>Leaks & Vulnerability Research</b>\n\nExample:\n<code>/leaks how to find credential leaks</code>\n<code>/leaks GitHub dorking for secrets</code>\n<code>/leaks CVE-2024-XXXX analysis</code>`,
      ctx: `Provide comprehensive leak and vulnerability research from a defensive standpoint. Include: technical methodology for finding/analyzing leaks, specific tools and queries used, how to respond (credential rotation, MFA, notification), and defensive measures organizations can take.`,
    },
    {
      command: "learn",
      regex: /^\/learn(?:\s+([\s\S]+))?/,
      hint: `${E.brain} <b>Learn Coding & Security — Educational</b>\n\nExample:\n<code>/learn Python for security beginners</code>\n<code>/learn how buffer overflows work and how to prevent them</code>\n<code>/learn OWASP Top 10 explained</code>`,
      ctx: `Provide a comprehensive educational explanation with: concept breakdown, step-by-step tutorial, complete working code examples, common mistakes to avoid, practice exercises, and resources for further learning. Teach thoroughly so the student genuinely understands. Focus on defensive understanding: how attacks work conceptually and how to prevent and detect them.`,
    },
    {
      command: "autoscript",
      regex: /^\/autoscript(?:\s+([\s\S]+))?/,
      hint: `${E.chip} <b>Defensive Automation Scripts — Logs, Alerts, Monitoring</b>\n\nExample:\n<code>/autoscript parse Apache access logs for suspicious requests</code>\n<code>/autoscript triage security alerts from a log file</code>\n<code>/autoscript monitor TLS certificate expiry</code>`,
      ctx: `Create a complete defensive automation script for the requested task. Provide full working code with: all dependencies, setup instructions, usage examples, and comments explaining how it works. Scripts must be for defence, monitoring, log analysis, or authorised testing of the user's own systems — never for stealing credentials, hijacking sessions, or attacking others.`,
    },
    {
      command: "analyze",
      regex: /^\/analyze(?:\s+([\s\S]+))?/,
      hint: `${E.magnify} <b>Malware / Code Analyzer</b>\n\nSend:\n<code>/analyze [paste code, URL, or describe sample]</code>`,
      ctx: `Perform a thorough cybersecurity analysis. Identify: malware type/family, malicious indicators, IOCs, obfuscation techniques, C2 mechanisms, persistence methods. Provide YARA detection signatures and defensive recommendations.`,
    },
    {
      command: "scan",
      regex: /^\/scan(?:\s+([\s\S]+))?/,
      hint: `${E.globe} <b>Website Security Scanner</b>\n\nSend:\n<code>/scan example.com</code>`,
      ctx: `Comprehensive security assessment for a system the user owns or is authorised to test: attack surface, vulnerability analysis, OWASP methodology, headers, SSL/TLS, misconfigurations, specific scanning commands (nmap, nikto, nuclei). State the authorisation requirement first.`,
    },
    {
      command: "phishing",
      regex: /^\/phishing(?:\s+([\s\S]+))?/,
      hint: `${E.eye} <b>Phishing Detector</b>\n\nSend:\n<code>/phishing [URL or paste email content]</code>`,
      ctx: `Analyze for phishing indicators. Check: URL patterns, brand impersonation, email headers (SPF/DKIM/DMARC), social engineering tactics. Verdict with confidence score.`,
    },
    {
      command: "exploit",
      regex: /^\/exploit(?:\s+([\s\S]+))?/,
      hint: `${E.skull} <b>Exploit Research</b>\n\nSend:\n<code>/exploit CVE-2024-XXXX</code> or describe the vulnerability`,
      ctx: `Full vulnerability research: technical explanation, affected versions, CVSS score, impact, patch/mitigation, and detection methods. Do not provide working exploit code — explain the flaw conceptually and how to fix and detect it.`,
    },
    {
      command: "obfuscate",
      regex: /^\/obfuscate(?:\s+([\s\S]+))?/,
      hint: `${E.eye} <b>Obfuscation Engine</b>\n\nSend:\n<code>/obfuscate [paste code]</code> — detects and obfuscates or fully deobfuscates`,
      ctx: `Detect if this code is obfuscated or plain. If obfuscated: fully deobfuscate, explain every technique used, show clean readable version, and explain what the code does from a defensive-analysis standpoint. Do not help obfuscate code to evade detection tooling.`,
    },
    {
      command: "ctf",
      regex: /^\/ctf(?:\s+([\s\S]+))?/,
      hint: `${E.trophy} <b>CTF Solver</b>\n\nSend:\n<code>/ctf [paste challenge description or code]</code>`,
      ctx: `Solve this CTF challenge completely: identify category, provide full step-by-step solution, all commands/scripts/code, explanation of the technique exploited, and the flag.`,
    },
    {
      command: "resources",
      regex: /^\/resources(?:\s+([\s\S]+))?/,
      hint: `${E.star} <b>Resources</b>\n\nSend:\n<code>/resources [topic]</code>`,
      ctx: `Detailed cybersecurity resources: specific tools with install commands, learning platforms, research papers, conference talks (DEF CON/Black Hat), communities, certifications, and actionable next steps.`,
    },
  ];

  // Register all command handlers
  for (const { command, regex, hint, ctx } of cmdDefs) {
    bot.onText(regex, async (msg, match) => {
      const chatId = msg.chat.id;
      const userId = msg.from?.id ?? chatId;
      if (checkAccess(userId, chatId)) return;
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
        await sendReply(chatId, userId, hint, HELP_KEYBOARD);
        return;
      }
      await handleAI(chatId, userId, input, ctx);
    });
    }
  
  // ── /start ────────────────────────────────────────────────────────────────

  bot.onText(/^\/start(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);
    await deleteLastBotMsg(chatId, userId);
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
    if (checkAccess(userId, chatId)) return;
    await deleteLastBotMsg(chatId, userId);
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
    if (checkAccess(userId, chatId)) return;
    clearSession(userId);
    await sendReply(chatId, userId,
      `${E.check} Conversation cleared.\n\n${E.lightning} Send me anything to begin.`,
      HELP_KEYBOARD,
    );
  });

  // ── /mode ─────────────────────────────────────────────────────────────────

  bot.onText(/^\/mode(?:\s+(.+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (checkAccess(userId, chatId)) return;
    const arg = match?.[1]?.trim().toLowerCase();
    if (arg === "detailed" || arg === "concise") {
      setMode(userId, arg);
      const icon = arg === "detailed" ? E.brain : E.lightning;
      await sendReply(chatId, userId,
        `${icon} Mode set to <b>${arg}</b>.\n${arg === "concise" ? "Short, focused." : "Full technical responses."}`,
        HELP_KEYBOARD,
      );
    } else {
      const s = getSession(userId);
      await sendReply(chatId, userId,
        `${E.wrench} Current mode: <b>${s.mode}</b>\n\nUse /mode detailed or /mode concise`,
        HELP_KEYBOARD,
      );
    }
  });

  // ── /status — available to ALL users ─────────────────────────────────────

    bot.onText(/^\/status(?:\s|$)/, async (msg) => {
      const chatId = msg.chat.id;
      const userId = msg.from?.id ?? chatId;
      if (checkAccess(userId, chatId)) return;
      const ps = getProviderStatus();
      const dot = (v: boolean) => v ? "🟢" : "🔴";
      const label = (v: boolean) => v ? "Configured" : "Not configured";
      const session = getSession(userId);
      await sendReply(chatId, userId,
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
      if (checkAccess(userId, chatId)) return;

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
      await sendReply(chatId, userId,
        `${E.lightning} <b>Aureluis-Ai — Live Ping Results</b>\n\n${lines.join("\n")}\n\n${summary}`,
        HELP_KEYBOARD,
      );
    });

      // ── /continue ─────────────────────────────────────────────────────────────

  bot.onText(/^\/continue(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);
    await handleAI(chatId, userId, "Continue from exactly where you left off. Do not repeat anything already said — just continue the response.", undefined);
  });

  // ── Admin commands ────────────────────────────────────────────────────────

  bot.onText(/^\/adminhelp(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    await sendReply(chatId, userId, ADMIN_HELP_MESSAGE, HELP_KEYBOARD);
  });

  bot.onText(/^\/stats(?:\s|$)/, async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (!isAdmin(userId)) { await bot.sendMessage(chatId, `${E.ban} Unauthorized.`, { parse_mode: "HTML" }); return; }
    const s = getStats();
    await sendReply(chatId, userId,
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
    await sendReply(chatId, userId,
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
    await sendReply(chatId, userId,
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
    await sendReply(chatId, userId,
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

  // ── Callback queries (inline buttons) ────────────────────────────────────

  bot.on("callback_query", async (query) => {
    const chatId = query.message?.chat.id;
    const userId = query.from.id;
    const msgId = query.message?.message_id;
    if (!chatId) return;
    await bot.answerCallbackQuery(query.id).catch(() => {});
    if (checkAccess(userId, chatId)) return;

    const data = query.data ?? "";

    if (data === "cmd_start") {
      if (msgId) await tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId, START_MESSAGE, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: MAIN_MENU_KEYBOARD,
      });
      setLastBotMessage(userId, sent.message_id);
      return;
    }

    if (data === "cmd_help") {
      if (msgId) await tryDelete(chatId, msgId);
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
      if (msgId) await tryDelete(chatId, msgId);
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
      if (msgId) await tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId,
        `${mode === "detailed" ? E.brain : E.lightning} Mode set to <b>${mode}</b>.`,
        { parse_mode: "HTML", reply_markup: HELP_KEYBOARD },
      );
      setLastBotMessage(userId, sent.message_id);
      return;
    }

    // Map callback_data → hint + AI context (mirrors cmdDefs)
    const buttonMap: Record<string, { hint: string; ctx: string }> = {
      cmd_code:       { hint: `${E.terminal} <b>Code Writer</b>\n\nWhat do you want coded? (language + task):`, ctx: `Write complete, production-quality code as requested. Full implementation, all imports, error handling, comments. Never truncate.` },
      cmd_analyze:    { hint: `${E.magnify} <b>Malware / Code Analyzer</b>\n\nPaste code, URL, or describe the sample:`, ctx: `Thorough cybersecurity analysis: malware type, IOCs, obfuscation, C2, persistence. YARA rules and defenses.` },
      cmd_hacktools:  { hint: `${E.wrench} <b>Defensive Tool Builder</b>\n\nDescribe the tool you need (authorised testing / defence):`, ctx: `Build a complete, professional defensive or authorised-testing tool. Full source, argument parsing, threading, error handling, usage examples. State the authorisation requirement.` },
      cmd_findgroups: { hint: `${E.globe} <b>Security Communities Finder</b>\n\nWhat type of communities/resources are you looking for?`, ctx: `Detailed intelligence on legitimate, public security communities and resources: names, what they offer, threat intelligence value for defenders.` },
      cmd_scam:       { hint: `${E.radioactive} <b>Scam Awareness</b>\n\nPaste a suspicious message to check the red flags:`, ctx: `Help the user recognise a scam: red flags, psychological tactics, what to do next, and how to report. Never write a usable scam template.` },
      cmd_leaks:      { hint: `${E.magnify} <b>Leaks & Vulnerability Research</b>\n\nWhat are you researching?`, ctx: `Comprehensive leak and vulnerability research: methodology, tools, queries, real examples, defensive response, and mitigation measures.` },
      cmd_autoscript: { hint: `${E.chip} <b>Defensive Automation Scripts</b>\n\nDescribe what you need automated (logs/alerts/monitoring):`, ctx: `Create complete defensive automation script with all dependencies, setup, usage examples, and technical explanation. Defence, monitoring, or authorised testing only.` },
      cmd_scan:       { hint: `${E.globe} <b>Website Scanner</b>\n\nEnter domain or URL:`, ctx: `Comprehensive security assessment: attack surface, OWASP methodology, headers, SSL, scanning commands (nmap, nikto, nuclei).` },
      cmd_phishing:   { hint: `${E.eye} <b>Phishing Detector</b>\n\nPaste URL or email content:`, ctx: `Phishing analysis: URL patterns, impersonation, SPF/DKIM/DMARC, social engineering. Verdict with confidence score.` },
      cmd_exploit:    { hint: `${E.skull} <b>Vulnerability Research</b>\n\nCVE ID or describe the vulnerability:`, ctx: `Full vulnerability research: explanation, CVSS, impact, patch/mitigation, detection. Do not provide working exploit code.` },
      cmd_obfuscate:  { hint: `${E.eye} <b>Obfuscation Analyzer</b>\n\nPaste code to analyze or deobfuscate:`, ctx: `Detect obfuscated vs plain; fully deobfuscate explaining every technique. Do not help obfuscate code to evade detection.` },
      cmd_ctf:        { hint: `${E.trophy} <b>CTF Solver</b>\n\nPaste the challenge:`, ctx: `Solve CTF completely: category, step-by-step, all code, technique explanation, flag.` },
      cmd_learn:      { hint: `${E.brain} <b>Learn Security & Coding</b>\n\nWhat do you want to learn?`, ctx: `Comprehensive educational explanation with concept breakdown, step-by-step tutorial, working code examples, exercises, and further learning resources. Defensive focus: how things work and how to prevent/detect them.` },
      cmd_resources:  { hint: `${E.star} <b>Resources</b>\n\nWhat topic?`, ctx: `Detailed cybersecurity resources: tools, platforms, research papers, communities, certifications, next steps.` },
    };

    const entry = buttonMap[data];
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
      if (msgId) await tryDelete(chatId, msgId);
      const sent = await bot.sendMessage(chatId, entry.hint, {
        parse_mode: "HTML",
        reply_markup: HELP_KEYBOARD,
      });
      setLastBotMessage(userId, sent.message_id);
      pendingContext.set(userId, entry.ctx);
    }
  });

  // ── File/document upload handler ─────────────────────────────────────────

  bot.on("document", async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);

    const doc = msg.document;
    if (!doc) return;

    const caption = msg.caption?.trim() ?? "";
    const filename = doc.file_name ?? "file";

    await tryDelete(chatId, msg.message_id);
    await sendTyping(chatId);

    const ack = await bot.sendMessage(
      chatId,
      // escapeHtml: the filename is sender-controlled — never interpolate it
      // raw into an HTML message or it can inject markup/links.
      `${E.magnify} Reading <code>${escapeHtml(filename)}</code>…`,
      { parse_mode: "HTML" },
    );

    const fileContent = await readTelegramFile(bot, doc.file_id, doc.mime_type, filename);

    await tryDelete(chatId, ack.message_id);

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

    const ctx = pendingContext.get(userId);
    if (ctx) pendingContext.delete(userId);

    await handleAI(chatId, userId, userPrompt, ctx);
  });

  // ── Free-form message handler ─────────────────────────────────────────────

  bot.on("message", async (msg) => {
    if (!msg.text) return;
    if (msg.text.startsWith("/")) return;

    const chatId = msg.chat.id;
    const userId = msg.from?.id ?? chatId;
    if (checkAccess(userId, chatId)) return;
    trackUser(userId, msg.from?.first_name, msg.from?.username);

    const text = msg.text.trim();
    if (!text) return;

    // Delete user message for clean UX (works only when bot has delete permissions)
    await tryDelete(chatId, msg.message_id);

    const ctx = pendingContext.get(userId);
    if (ctx) pendingContext.delete(userId);

    await handleAI(chatId, userId, text, ctx);
  });

  // ── Error handling ────────────────────────────────────────────────────────

  bot.on("polling_error", (err) => logger.error({ err }, "Telegram polling error"));
  bot.on("error", (err) => logger.error({ err }, "Telegram bot error"));

  logger.info("Aureluis-Ai Telegram bot started (polling)");
  return bot;
      }

      
