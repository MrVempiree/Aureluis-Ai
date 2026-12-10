import { E } from "./emojis.js";

// ── Inline-button map ────────────────────────────────────────────────────────
// Maps callback_data → hint + AI context. Mirrors the slash commands in
// commandDefs.ts: the same owner-only gate applies (cmd_exploit /
// cmd_hacktools are owner-only). Moved verbatim from bot/index.ts.

export interface ButtonEntry {
  hint: string;
  ctx: string;
}

export const BUTTON_MAP: Record<string, ButtonEntry> = {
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
