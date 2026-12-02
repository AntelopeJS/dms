import { readFileSync } from "node:fs";

/**
 * @param {string} file A JSON file
 * @returns {unknown} Its parsed content
 */
export function readJsonFile(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}
