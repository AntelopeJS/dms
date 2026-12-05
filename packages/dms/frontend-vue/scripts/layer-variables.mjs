import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DECLARATION = /(--[\w-]+)['"]?\s*:|['"`](--[\w-]+)['"`]/g;
const SOURCE = /\.(?:css|vue|ts|mts|js|mjs)$/;
const SKIPPED = new Set(["node_modules", ".nuxt", ".output", "dist"]);

/**
 * The variables libraries set at run time, which no stylesheet of the layer
 * declares: Reka UI's, and the toaster's of Nuxt UI.
 */
export const LIBRARY_VARIABLES = ["--reka-*", "--front-height"];

/**
 * @param {string} folder
 * @returns {string[]} The custom properties the sources under `folder` declare: in a stylesheet, a `<style>` block, a `style` attribute, a `:style` key or a `[--x:…]` class, or name in a string of their own, as `setProperty("--x", value)` does.
 */
export function declaredVariables(folder) {
  /** @type {Set<string>} */
  const names = new Set();
  /** @type {string[]} */
  const entries = readdirSync(folder, { recursive: true });
  for (const entry of entries) {
    if (
      !SOURCE.test(entry) ||
      entry.split(/[\\/]/).some((part) => SKIPPED.has(part))
    )
      continue;
    /** @type {string} */
    const text = readFileSync(join(folder, entry), "utf8");
    for (const match of text.matchAll(DECLARATION))
      names.add(match[1] ?? match[2]);
  }
  return [...names].sort((left, right) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
}
