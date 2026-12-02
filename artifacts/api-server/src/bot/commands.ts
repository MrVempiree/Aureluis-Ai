import { E } from "./emojis.js";

// Defensive cybersecurity assistant. Commands that used to solicit
// functional malware or phishing output (/malware, /phishpage, /sourcecode)
// were removed on 2026-11-30: this bot helps with detection, analysis,
// hardening, and authorised testing — it does not build attacks.

/**
 * Commands restricted to the bot owner (an id in ADMIN_IDS). They stay in
 * the command menu so the owner can use them, but any other user gets a
 * denial instead of an AI answer. This gates the features rather than
 * deleting them: /exploit and /hacktools keep working for the owner.
 * Enforcement lives in bot/index.ts (command handlers + inline buttons)
 * via canUseCommand — see __tests__/commands.test.ts.
 */
export const OWNER_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  "exploit",
  "hacktools",
]);

export function isOwnerOnlyCommand(command: string): boolean {
  return OWNER_ONLY_COMMANDS.has(command);
}

/** Fails closed for the owner-only set: anyone else is denied. */
export function canUseCommand(command: string, isAdminUser: boolean): boolean {
  return !isOwnerOnlyCommand(command) || isAdminUser;
}

export const COMMANDS = [
  { command: "start",      description: "Start Aureluis-Ai" },
  { command: "help",       description: "All commands & usage" },
  { command: "status",     description: "Check AI provider status" },
  { command: "ping",       description: "Live test all AI providers" },
  { command: "code",       description: "Write code in any language" },
  { command: "hacktools",  description: "Build defensive / authorised-testing tools (owner only)" },
  { command: "findgroups", description: "Find legitimate security communities" },
  { command: "scam",       description: "Scam awareness: spot the red flags" },
  { command: "leaks",      description: "Leaks & vulnerability research" },
  { command: "learn",      description: "Learn coding & security" },
  { command: "autoscript", description: "Defensive automation scripts" },
  { command: "analyze",    description: "Analyze malware, code or URLs" },
  { command: "scan",       description: "Website security scan (authorised scope)" },
  { command: "exploit",    description: "Vulnerability research & patching (owner only)" },
  { command: "obfuscate",  description: "Analyze and deobfuscate code" },
  { command: "ctf",        description: "CTF challenge solver" },
  { command: "resources",  description: "Cybersecurity resources" },
  { command: "continue",   description: "Continue last response" },
  { command: "clear",      description: "Clear conversation history" },
  { command: "mode",       description: "Set response mode (detailed/concise)" },
];

export const START_MESSAGE = [
  `<b>𝐖𝐄𝐋𝐂𝐎𝐌𝐄 𝐓𝐎 𝐀𝐔𝐑𝐄𝐋𝐔𝐈𝐒-𝐀𝐈</b>`,
  ``,
  `<blockquote>Your defensive cybersecurity assistant.`,
  `Detection, analysis, and hardening — for systems you own or are authorised to test.`,
  `This bot does not build malware, phishing pages, or working exploits.</blockquote>`,
  ``,
  `<i>Powered by</i> <b>GPT-4o · Llama-3.3 · Gemini 2.0</b> — <i>triple AI fallback, always online.</i>`,
  ``,
  `<b>𝐖𝐇𝐀𝐓 ɪ ᴄᴀɴ ᴅᴏ</b>`,
  ``,
  `${E.shield} <b>Defensive & Education</b>`,
  `  ↳ Code in any language — C, Python, Rust, Go, ASM`,
  `  ↳ Malware analysis: IOCs, YARA rules, detection & defence`,
  `  ↳ Phishing detection: URL, header & content analysis`,
  `  ↳ Scam awareness: red flags and how to report`,
  ``,
  `${E.magnify} <b>Analysis & Intelligence</b>`,
  `  ↳ Website security assessment (authorised scope)`,
  `  ↳ CVE research: impact, CVSS, patches & mitigations`,
  `  ↳ Leaks & breach analysis, defensive incident response`,
  `  ↳ CTF walkthroughs, wargames, reverse engineering (lab)`,
  ``,
  `<blockquote><b>Authorised testing only. Defence first.</b></blockquote>`,
  ``,
  `Type /help to see all commands.`,
  `Or just <i>ask me anything</i> — ᴢ ɢᴘᴛ is listening.`,
].join("\n");

export const HELP_MESSAGE = [
  `${E.lightning} <b>Aureluis-Ai — All Commands</b>`,
  ``,
  `${E.terminal} /code — Write code in any language`,
  `${E.wrench} /hacktools — Defensive / pentest tools (authorised use, owner only)`,
  `${E.globe} /findgroups — Security communities & resources`,
  `${E.radioactive} /scam — Scam awareness: spot the red flags`,
  `${E.magnify} /leaks — Leaks & vulnerability research`,
  `${E.brain} /learn — Learn coding & security`,
  `${E.chip} /autoscript — Defensive automation scripts`,
  `${E.magnify} /analyze — Analyze malware or code`,
  `${E.globe} /scan — Website security scan`,
  `${E.skull} /exploit — Vulnerability research & patching (owner only)`,
  `${E.eye} /obfuscate — Analyze/deobfuscate code`,
  `${E.trophy} /ctf — CTF challenge solver`,
  `${E.star} /resources — Cybersecurity resources`,
  ``,
  `${E.wrench} /mode — Toggle detailed/concise`,
  `${E.check} /clear — Clear conversation`,
  `${E.lightning} /continue — Continue last response`,
  `${E.shield} /status — AI provider key status`,
  `${E.lightning} /ping — Live test all AI providers`,
].join("\n");

export const ADMIN_HELP_MESSAGE = [
  `${E.admin} <b>Admin Commands</b>`,
  ``,
  `/stats — Bot statistics`,
  `/users — Recent user IDs`,
  `/ban [id] — Ban a user`,
  `/unban [id] — Unban a user`,
  `/broadcast [msg] — Send to all users`,
  `/public on|off — Toggle public mode`,
  `/clearall — Clear all sessions`,
  `/addadmin [id] — Add admin`,
].join("\n");
