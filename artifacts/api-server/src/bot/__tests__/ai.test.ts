import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectProviders, getProviderStatus } from "../ai.js";

const tmpDirs: string[] = [];

afterEach(() => {
  vi.resetModules();
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.SESSION_STORE_PATH;
  for (const dir of tmpDirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe("selectProviders (fallback order)", () => {
  it("orders configured providers Gemini → Groq → OpenRouter", () => {
    expect(selectProviders({ gemini: true, groq: true, openai: true })).toEqual(
      ["gemini", "groq", "openai"],
    );
  });

  it("skips unconfigured providers, keeping priority order", () => {
    expect(
      selectProviders({ gemini: false, groq: true, openai: true }),
    ).toEqual(["groq", "openai"]);
    expect(
      selectProviders({ gemini: true, groq: false, openai: true }),
    ).toEqual(["gemini", "openai"]);
    expect(
      selectProviders({ gemini: false, groq: false, openai: true }),
    ).toEqual(["openai"]);
  });

  it("returns [] when no provider is configured", () => {
    expect(
      selectProviders({ gemini: false, groq: false, openai: false }),
    ).toEqual([]);
  });
});

describe("getProviderStatus", () => {
  it("reflects which provider keys are present in the environment", () => {
    expect(getProviderStatus()).toEqual({
      groq: false,
      gemini: false,
      openai: false,
    });
    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    expect(getProviderStatus()).toEqual({
      groq: true,
      gemini: false,
      openai: true,
    });
  });

  it("reads OPENROUTER_API_KEY, not OPENAI_API_KEY, for the OpenRouter provider", () => {
    process.env.OPENAI_API_KEY = "not-read-by-the-code";
    expect(getProviderStatus().openai).toBe(false);
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    expect(getProviderStatus().openai).toBe(true);
    delete process.env.OPENAI_API_KEY;
  });
});

describe("askAI with no providers configured", () => {
  it("returns provider 'none' and the unavailable message instead of crediting groq", async () => {
    // ai.ts builds its provider clients once, at module load, so re-import
    // a fresh module with no keys set. Sessions are persisted by askAI, so
    // point the store at a temp file too.
    vi.resetModules();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const dir = mkdtempSync(join(tmpdir(), "aureluis-ai-"));
    tmpDirs.push(dir);
    process.env.SESSION_STORE_PATH = join(dir, "sessions.json");
    const ai = await import("../ai.js");
    const res = await ai.askAI(999_001, "hello");
    expect(res.provider).toBe("none");
    expect(res.reply).toContain("unavailable");
  });
});
