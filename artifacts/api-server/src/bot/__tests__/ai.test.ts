import { describe, it, expect, afterEach } from "vitest";
import { selectProviders, getProviderStatus } from "../ai.js";

afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
});

describe("selectProviders (fallback order)", () => {
  it("orders configured providers Gemini → Groq → OpenRouter", () => {
    expect(
      selectProviders({ gemini: true, groq: true, openai: true }),
    ).toEqual(["gemini", "groq", "openai"]);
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
