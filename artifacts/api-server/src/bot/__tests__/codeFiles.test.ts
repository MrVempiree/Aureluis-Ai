import { describe, it, expect } from "vitest";
import { extractCodeFiles, buildJsonBundle } from "../codeFiles.js";

describe("extractCodeFiles", () => {
  it("extracts a single fenced block with the right extension", () => {
    const files = extractCodeFiles('Here is the script:\n```python\nprint("hi")\n```');
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      filename: "code.py",
      language: "python",
      code: 'print("hi")',
    });
    expect(files[0]!.buffer.toString("utf-8")).toBe('print("hi")');
  });

  it("numbers repeated blocks of the same language per extension", () => {
    const files = extractCodeFiles(
      "```py\na = 1\n```\n```python\nb = 2\n```\n```js\nc = 3\n```",
    );
    expect(files.map((f) => f.filename)).toEqual(["code.py", "code_2.py", "code.js"]);
  });

  it("maps language aliases and falls back to txt for unknown tags", () => {
    const files = extractCodeFiles(
      "```c++\nint main() {}\n```\n```brainfuck\n++.\n```\n```TypeScript\nconst x = 1;\n```",
    );
    expect(files.map((f) => f.filename)).toEqual(["code.cpp", "code.txt", "code.ts"]);
    expect(files[1]!.language).toBe("brainfuck");
  });

  it("skips empty blocks and returns [] when there are no blocks", () => {
    expect(extractCodeFiles("```python\n   \n```")).toEqual([]);
    expect(extractCodeFiles("just plain text, no fences")).toEqual([]);
    expect(extractCodeFiles("")).toEqual([]);
  });

  it("ignores a block with no language tag", () => {
    // The pattern requires a language tag after the opening fence.
    expect(extractCodeFiles("```\nno lang\n```")).toEqual([]);
  });
});

describe("buildJsonBundle", () => {
  it("bundles extracted files with metadata as valid JSON", () => {
    const files = extractCodeFiles("```python\nprint(1)\n```\n```js\nconsole.log(2)\n```");
    const parsed = JSON.parse(buildJsonBundle(files).toString("utf-8"));
    expect(parsed.generated_by).toBe("Aureluis-Ai");
    expect(parsed.total_files).toBe(2);
    expect(parsed.files.map((f: { filename: string }) => f.filename)).toEqual([
      "code.py",
      "code.js",
    ]);
    expect(parsed.files[0].code).toBe("print(1)");
    expect(parsed.files[0].size_bytes).toBe(Buffer.byteLength("print(1)", "utf-8"));
    expect(typeof parsed.timestamp).toBe("string");
  });

  it("bundles an empty list", () => {
    const parsed = JSON.parse(buildJsonBundle([]).toString("utf-8"));
    expect(parsed.total_files).toBe(0);
    expect(parsed.files).toEqual([]);
  });
});
