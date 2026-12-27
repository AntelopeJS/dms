import fs from "node:fs";
import { mock } from "node:test";

/** Calls `save` right after the next read of `file`, as an editor saves while the builder parses, until `mock.restoreAll()`. */
export function saveAfterNextRead(file: string, save: () => void): void {
  const readFile = fs.readFileSync;
  let isSaved = false;
  mock.method(fs, "readFileSync", (target: string, encoding: "utf8") => {
    const text = readFile(target, encoding);
    if (!isSaved && target === file) {
      isSaved = true;
      save();
    }
    return text;
  });
}
