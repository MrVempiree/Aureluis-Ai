import { describe, it, expect, vi, afterEach } from "vitest";
import type TelegramBot from "node-telegram-bot-api";
import { sanitizeFenceLanguage, readTelegramFile } from "../fileReader.js";

describe("sanitizeFenceLanguage", () => {
  it("keeps plain language tags, including c++ / c#", () => {
    expect(sanitizeFenceLanguage("py")).toBe("py");
    expect(sanitizeFenceLanguage("c++")).toBe("c++");
    expect(sanitizeFenceLanguage("c#")).toBe("c#");
  });

  it("strips backticks and newlines so a crafted extension cannot break out of the fence", () => {
    expect(sanitizeFenceLanguage("md\n```\nINJECTED")).toBe("mdinjected");
    expect(sanitizeFenceLanguage("js`")).toBe("js");
  });

  it("falls back to txt for empty or fully-unsafe input and caps length", () => {
    expect(sanitizeFenceLanguage("")).toBe("txt");
    expect(sanitizeFenceLanguage("!!!")).toBe("txt");
    expect(sanitizeFenceLanguage("a".repeat(30))).toHaveLength(20);
  });
});

describe("readTelegramFile", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.TELEGRAM_BOT_TOKEN;
  });

  function mockBot() {
    return {
      getFile: vi.fn(async () => ({ file_path: "documents/hello.txt" })),
    } as unknown as TelegramBot;
  }

  function stubFetch(body: string, contentLength?: number) {
    process.env.TELEGRAM_BOT_TOKEN = "test-token";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const headers = new Headers();
        if (contentLength !== undefined)
          headers.set("content-length", String(contentLength));
        return new Response(body, { headers });
      }),
    );
  }

  it("returns text content inside a fenced block with the file extension", async () => {
    stubFetch("hello world", 11);
    const out = await readTelegramFile(
      mockBot(),
      "file-id",
      "text/plain",
      "hello.txt",
    );
    expect(out).toContain('[User uploaded file: "hello.txt"]');
    expect(out).toContain("```txt\nhello world\n```");
  });

  it("never lets a crafted filename break out of the code fence", async () => {
    stubFetch("hello world", 11);
    const out = await readTelegramFile(
      mockBot(),
      "file-id",
      "text/plain",
      "evil.md\n```\nINJECTED",
    );
    // The filename is echoed verbatim in the header line (it is data, not
    // markup), but the fence itself must use the sanitised language tag —
    // the attacker's backticks/newlines must not open a second fence.
    expect(out).toBe(
      '[User uploaded file: "evil.md\n```\nINJECTED"]\n```mdinjected\nhello world\n```',
    );
  });

  it("returns a metadata notice for binary files without downloading them", async () => {
    const fetchMock = vi.fn(async () => new Response(""));
    vi.stubGlobal("fetch", fetchMock);
    const out = await readTelegramFile(
      mockBot(),
      "file-id",
      "application/x-msdownload",
      "setup.exe",
    );
    expect(out).toContain("binary file");
    expect(out).toContain("setup.exe");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses files over the 512 KB cap based on content-length", async () => {
    stubFetch("x".repeat(10), 600 * 1024);
    const out = await readTelegramFile(
      mockBot(),
      "file-id",
      "text/plain",
      "big.txt",
    );
    expect(out).toContain("too large");
    expect(out).not.toContain("xxxxxxxxxx");
  });

  it("streams the body and truncates at 512 KB when no content-length is sent", async () => {
    // No content-length header: the old code buffered the whole body first.
    stubFetch("x".repeat(600 * 1024));
    const out = await readTelegramFile(
      mockBot(),
      "file-id",
      "text/plain",
      "big.txt",
    );
    expect(out).not.toBeNull();
    expect(out).toContain("content truncated to 512 KB");
    // Only the first 512 KB is kept, never the full 600 KB body.
    expect(out!.length).toBeLessThan(530 * 1024);
    expect(out!.length).toBeGreaterThan(500 * 1024);
  });

  it("returns null when the Telegram file has no download path", async () => {
    const bot = { getFile: vi.fn(async () => ({})) } as unknown as TelegramBot;
    const out = await readTelegramFile(
      bot,
      "file-id",
      "text/plain",
      "hello.txt",
    );
    expect(out).toBeNull();
  });
});
