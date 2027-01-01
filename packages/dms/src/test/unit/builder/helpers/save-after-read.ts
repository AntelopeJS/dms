import fs from "node:fs";
import path from "node:path";
import { mock } from "node:test";

/**
 * Calls `save` right after the next read of `file`, as an editor saves while the builder parses, until `mock.restoreAll()`.
 * A read matches whatever separators its path is written with: ts-morph reads `C:/app/src/page.ts` where Windows spells `C:\app\src\page.ts`.
 */
export function saveAfterNextRead(file: string, save: () => void): void {
  const readFile = fs.readFileSync;
  const target = path.resolve(file);
  let isSaved = false;
  mock.method(fs, "readFileSync", (read: string, encoding: "utf8") => {
    const text = readFile(read, encoding);
    if (!isSaved && path.resolve(read) === target) {
      isSaved = true;
      save();
    }
    return text;
  });
}
