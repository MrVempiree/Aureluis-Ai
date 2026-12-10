import { E } from "./emojis.js";

// ── AI command definitions ───────────────────────────────────────────────────
// Each entry: the command name, the regex that matches it, the hint shown
// when the user sends the command without input, and the AI context prefix
// sent with the user input. Moved verbatim from bot/index.ts so the
// registration loop and the tests can share one source of truth.

export interface CommandDef {
  command: string;
  regex: RegExp;
  hint: string;
  ctx: string;
}

export const COMMAND_DEFS: CommandDef[] = [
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
    ctx: `Create a complete defensive automation script for the requested task. Provide full working code with: all dependencies, setup instructions, usage examples, and comments explaining how it works. Scripts must be for defence, monitoring, log analysis, or authorised testing of the user\u2019s own systems — never for stealing credentials, hijacking sessions, or attacking others.`,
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
