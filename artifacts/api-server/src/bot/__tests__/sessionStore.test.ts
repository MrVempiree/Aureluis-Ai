import { describe, it, expect, afterEach } from "vitest";
import { join } from "node:path";
import { resolveSessionStorePath } from "../session.js";

afterEach(() => {
  delete process.env.SESSION_STORE_PATH;
});

describe("resolveSessionStorePath", () => {
  it("returns null when SESSION_STORE_PATH is empty (persistence off)", () => {
    process.env.SESSION_STORE_PATH = "";
    expect(resolveSessionStorePath()).toBeNull();
    process.env.SESSION_STORE_PATH = "   ";
    expect(resolveSessionStorePath()).toBeNull();
  });

  it("returns the configured path, trimmed", () => {
    process.env.SESSION_STORE_PATH = "  /tmp/custom-sessions.json  ";
    expect(resolveSessionStorePath()).toBe("/tmp/custom-sessions.json");
  });

  it("defaults to data/sessions.json under the working directory when unset", () => {
    delete process.env.SESSION_STORE_PATH;
    expect(resolveSessionStorePath()).toBe(
      join(process.cwd(), "data", "sessions.json"),
    );
  });
});
