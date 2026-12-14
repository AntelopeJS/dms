import { readFileSync } from "node:fs";

const LOCK = new URL("../pnpm-lock.yaml", import.meta.url);

/**
 * @param {string} name An npm package name
 * @returns {string[]} The releases of `name` that `pnpm-lock.yaml` resolves
 */
export function lockedReleases(name) {
  const pattern = new RegExp(`^ {2}${name}@(\\d[^(:\\s]*)[(:]`, "gmu");
  const lock = readFileSync(LOCK, "utf8");
  return [...new Set([...lock.matchAll(pattern)].map((match) => match[1]))];
}
