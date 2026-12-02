import { describe, it, expect } from "vitest";
import {
  escapeHtml,
  formatForTelegram,
  splitMessage,
  stripHtml,
} from "../formatter.js";

describe("escapeHtml", () => {
  it("escapes &, < and >", () => {
    expect(escapeHtml(`<a href="x">&`)).toBe(`&lt;a href="x"&gt;&amp;`);
  });

  it("leaves plain text untouched", () => {
    expect(escapeHtml("hello world")).toBe("hello world");
  });
});

describe("formatForTelegram", () => {
  it("converts bold, inline code and fenced code to Telegram HTML, escaping code content", () => {
    const out = formatForTelegram(
      "**bold** and `x < y` and\n```js\nif (a < b) {}\n```",
    );
    expect(out).toContain("<b>bold</b>");
    expect(out).toContain("<code>x &lt; y</code>");
    expect(out).toContain("<pre><code>if (a &lt; b) {}</code></pre>");
  });

  it("escapes unknown HTML tags instead of passing them through", () => {
    expect(formatForTelegram("<script>alert(1)</script>")).toContain(
      "&lt;script&gt;",
    );
    expect(formatForTelegram("<b>ok</b>")).toContain("<b>ok</b>");
  });

  it("lets <tg-emoji> tags pass through untouched", () => {
    const tag = `<tg-emoji emoji-id="123">🔥</tg-emoji>`;
    expect(formatForTelegram(`hi ${tag}`)).toContain(tag);
  });
});

describe("splitMessage", () => {
  it("returns a single chunk for short text", () => {
    expect(splitMessage("hello")).toEqual(["hello"]);
  });

  it("splits long text into chunks under the limit", () => {
    const text = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
    const chunks = splitMessage(text, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(100);
    expect(chunks.join("\n")).toContain("line 99");
  });

  it("never leaves a chunk with an unclosed <b> tag", () => {
    const text = "<b>" + "x ".repeat(300) + "</b>";
    const chunks = splitMessage(text, 100);
    for (const c of chunks) {
      const opens = (c.match(/<b>/g) ?? []).length;
      const closes = (c.match(/<\/b>/g) ?? []).length;
      expect(opens).toBe(closes);
    }
  });
});

describe("stripHtml", () => {
  it("removes tags and unescapes entities", () => {
    expect(stripHtml("<b>hi</b> &lt;x&gt;")).toBe("hi <x>");
  });
});
