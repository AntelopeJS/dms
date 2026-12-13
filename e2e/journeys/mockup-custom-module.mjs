import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { BRIDGE_CREDENTIAL, fieldOf, itemsOf, parseJson, toolText, withBridge } from "../mcp-bridge.mjs";
import { POLL_MS, RESTART_TIMEOUT_MS, backendLog, operation } from "./database-connect/steps.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("../mcp-bridge.mjs").Session} Session
 */

const MOCKUP = "fleet-app";
const ROOT = { id: "fleet", title: "Fleet", icon: "i-ph-truck", description: "Vehicles and the drivers who use them." };
const PAGE = "vehicles";
const ROUTE = `/modules/${ROOT.id}/${PAGE}`;
const KPI = { title: "Vehicles", staticValue: 12 };
const EAGER_POLL_MS = 100;

/**
 * @param {Ctx} ctx
 * @returns {Promise<unknown>} The `installed` the mockup's state gives its custom module
 */
async function customInstalled(ctx) {
  const state = await ctx.api(`GET the ${MOCKUP} mockup`, { method: "GET", path: `/api/mockup/${MOCKUP}` });
  const module = itemsOf(fieldOf(state.body, "modules")).find((entry) => fieldOf(entry, "id") === ROOT.id);
  return fieldOf(module, "installed");
}

/**
 * @param {string} root The run's playground
 * @returns {string} The bridge credential the serving backend published, as written
 */
function publishedCredential(root) {
  return readFileSync(join(root, BRIDGE_CREDENTIAL), "utf8");
}

/**
 * @param {string} root The run's playground
 * @param {string} before The credential published before the restart
 * @returns {Promise<boolean>} Whether a restarted backend published another credential in time
 */
async function untilRestarted(root, before) {
  const deadline = Date.now() + RESTART_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (publishedCredential(root) !== before) return true;
    await sleep(EAGER_POLL_MS);
  }
  return false;
}

/**
 * Calls `name` until it answers ok or the restart deadline passes, following each restart of the project. It
 * calls again at once, as an agent's next call follows the restart, so the call lands as soon as the restarted
 * project answers.
 *
 * @param {Session} session
 * @param {string} name
 * @param {Record<string, unknown>} args
 * @param {(answer: { ok: boolean, data: unknown, raw: string }) => boolean} done Whether the answer ends the wait
 * @returns {Promise<{ ok: boolean, data: unknown, raw: string }>} The last answer
 */
async function untilDone(session, name, args, done) {
  const deadline = Date.now() + RESTART_TIMEOUT_MS;
  let answer = { ok: false, data: undefined, raw: "" };
  while (Date.now() < deadline) {
    answer = await session
      .followRestart()
      .then(() => operation(session, name, args))
      .catch((/** @type {unknown} */ error) => ({ ok: false, data: undefined, raw: String(error) }));
    if (done(answer)) return answer;
    await sleep(EAGER_POLL_MS);
  }
  return answer;
}

/**
 * @param {Session} session
 * @returns {Promise<unknown>} The page's report once `page_verify` passes it, or the last report
 */
async function untilServed(session) {
  const deadline = Date.now() + RESTART_TIMEOUT_MS;
  let report;
  while (Date.now() < deadline) {
    report = await session
      .followRestart()
      .then(() => session.call("page_verify", { page: ROUTE, viewports: ["desktop"] }))
      .then((answer) => parseJson(toolText(answer).text), (/** @type {unknown} */ error) => String(error));
    if (fieldOf(itemsOf(fieldOf(report, "pages"))[0], "ok") === true) return report;
    await sleep(POLL_MS);
  }
  return report;
}

/** A mockup's custom module built into the project, as the dms-mockup-build skill builds one. They open no tab, so `e2e/integration/journeys.test.mjs` runs them. */
export const journeys = [];

/** The command-line journeys of the feature. */
export const commandLineJourneys = [
  {
    id: "mockup-custom-module-builds-into-a-local-module",
    title: "under ajs project dev -w, a mockup's custom module built with CreateLocalModule and its root restarts the project with modules/fleet loaded, serves its page at /modules/fleet to the owner, and the mockup then marks the module installed",
    entryPoint: "MCP tools builder_configure_project, builder_compose_page, page_verify; GET /api/mockup/<name>",
    backend: "watch",
    standby: false,
    last: true,
    async run(/** @type {Ctx} */ ctx) {
      writeSpec(ctx, MOCKUP, {
        title: "Fleet",
        modules: [{ id: ROOT.id, title: ROOT.title, icon: ROOT.icon }],
        pages: [{ id: PAGE, title: "Vehicles", module: ROOT.id, tree: [{ type: "KpiCard", options: KPI }] }],
      });
      await ctx.verify("before the build, the mockup has the custom module to install", [
        ctx.equal("the mockup compiles its page", await compiledPages(ctx, MOCKUP, 1), 1),
        ctx.equal("the custom module is not installed", await customInstalled(ctx), false),
      ], { critical: true });
      await withBridge(ctx, async (session) => {
        const steps = [{ op: "CreateLocalModule", id: ROOT.id, path: `modules/${ROOT.id}`, root: ROOT }];
        const root = ctx.state.runPlayground ?? ctx.state.playground;
        const before = publishedCredential(root);
        await operation(session, "builder_configure_project", { steps });
        const written = await operation(session, "builder_configure_project", { steps });
        await ctx.verify("the build writes the module", [
          ctx.holds("ConfigureProject answers ok", written.ok, written.raw.slice(0, 600)),
          ctx.holds("the project restarts", await untilRestarted(root, before), "no backend published a new credential"),
        ], { critical: true });
        const composed = await untilDone(
          session,
          "builder_compose_page",
          {
            create: { name: PAGE, displayName: "Vehicles", category: `modules.${ROOT.id}`, description: "The vehicles of the fleet." },
            blocks: [{ name: "count", type: "KpiCard", config: KPI }],
          },
          (answer) => answer.ok || answer.raw.includes("duplicate"),
        );
        await ctx.verify("the build writes the page into the module", [
          ctx.holds("ComposePage wrote the page", composed.ok || composed.raw.includes("duplicate"), composed.raw.slice(0, 600)),
          ctx.holds("its file is under modules/fleet/src", existsSync(join(root, "modules", ROOT.id, "src", `${PAGE}.ts`)), composed.raw.slice(0, 600)),
        ], { critical: true });
        const report = await untilServed(session);
        const [page] = itemsOf(fieldOf(report, "pages"));
        const log = backendLog(ctx);
        await ctx.verify("the restarted project serves the page to the owner", [
          ctx.holds("core installed the module", !log.includes(`Install failed for ${ROOT.id}`), log.split("\n").filter((line) => line.includes(ROOT.id) || line.includes("ExecError")).slice(-6).join("\n")),
          ctx.equal("page_verify signs in as the owner", fieldOf(fieldOf(report, "account"), "kind"), "owner"),
          ctx.holds("the page passes", fieldOf(page, "ok") === true, JSON.stringify(report).slice(0, 800)),
        ], { critical: true });
      });
      await ctx.verify("once the project runs it, the mockup marks the custom module installed", [
        ctx.equal("the custom module is installed", await customInstalled(ctx), true),
      ]);
    },
  },
];
