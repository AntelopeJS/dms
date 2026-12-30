import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fieldOf, itemsOf } from "../../mcp-bridge.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const COMPILE_TIMEOUT_MS = 30_000;
const POLL_MS = 500;
const UNTIL_TIMEOUT_MS = 60_000;
const UNTIL_POLL_MS = 250;

/**
 * Writes a mockup's spec under the run's `mockups/`, which the development backend watches.
 *
 * @param {Ctx} ctx
 * @param {string} name
 * @param {{ title: string, design?: string, categories?: unknown[], pages: unknown[] }} spec
 */
export function writeSpec(ctx, name, spec) {
  const folder = join(ctx.state.runPlayground ?? ctx.state.playground, "mockups", name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "spec.json"), JSON.stringify({ version: 1, ...spec }));
}

/**
 * Writes a named composition under the run's `design/components/`, which the development backend reads.
 *
 * @param {Ctx} ctx
 * @param {string} name
 * @param {Record<string, unknown>} definition
 */
export function writeDefinition(ctx, name, definition) {
  const folder = join(ctx.state.runPlayground ?? ctx.state.playground, "design", "components");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.json`), JSON.stringify(definition));
}

/**
 * Waits until the backend compiled `count` pages of the mockup `name`.
 *
 * @param {Ctx} ctx
 * @param {string} name
 * @param {number} count
 */
export async function compiledPages(ctx, name, count) {
  const deadline = Date.now() + COMPILE_TIMEOUT_MS;
  for (;;) {
    const state = await ctx.api(`GET the ${name} mockup`, { method: "GET", path: `/api/mockup/${name}` });
    const pages = itemsOf(fieldOf(state.body, "pages"));
    if (pages.length === count || Date.now() > deadline) return pages.length;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/**
 * Verifies the mockup compiled `count` pages and returns a signed-in admin tab.
 *
 * @param {Ctx} ctx
 * @param {string} name
 * @param {number} count
 */
export async function openAdminForMockup(ctx, name, count) {
  await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, count), count)], { critical: true });
  const tab = await ctx.tab("admin");
  await tab.signIn("admin");
  return tab;
}

/**
 * @template T
 * @param {() => T | Promise<T>} read
 * @param {(value: T) => boolean} accept
 * @param {number} [timeoutMs]
 */
export async function until(read, accept, timeoutMs = UNTIL_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!accept(value) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, UNTIL_POLL_MS));
    value = await read();
  }
  return value;
}
