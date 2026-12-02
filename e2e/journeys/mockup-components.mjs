import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fieldOf, itemsOf, parseJson, toolText, withBridge } from "../mcp-bridge.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const MOCKUP = "custom-sections";
const CLUB = "club-card";
const PROMO = "spring-promo";
const PREVIEW_PATH = "/dms-preview";
const WAIT_MS = 30_000;
const POLL_MS = 250;

const CLUB_TREE = {
  component: "DmsCardPanel",
  children: [
    { component: "DmsSectionHeader", props: { title: "Club members" } },
    { component: "DmsStatusPill", props: { label: "Gold tier", tone: "warning" } },
  ],
};

/**
 * @template T
 * @param {() => Promise<T>} read
 * @param {(value: T) => boolean} accept
 */
async function until(read, accept) {
  const deadline = Date.now() + WAIT_MS;
  let value = await read();
  while (!accept(value) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    value = await read();
  }
  return value;
}

/**
 * @param {import("playwright-core").Page} page
 */
async function frameText(page) {
  const frame = page.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
  return frame ? await frame.evaluate(() => document.body.innerText).catch(() => "") : "";
}

/**
 * @param {import("playwright-core").Page} page
 * @param {string} pointer
 * @param {string} name
 */
async function convert(page, pointer, name) {
  await page.locator(`[data-dms-mockup-layer="${pointer}"]`).click();
  await page.locator("[data-dms-mockup-convert-open]").click();
  await page.locator("[data-dms-mockup-convert-name]").fill(name);
  await page.locator("[data-dms-mockup-convert-submit]").click();
}

/** Converting a custom section into a reusable component, in the development-only mockup editor. */
export const journeys = [
  {
    id: "mockup-convert-custom-section",
    title: "the editor converts a composed custom section into a reusable component that builder_catalog lists with its props, and links a custom zone to the component it becomes",
    entryPoint: `/mockup?name=${MOCKUP}`,
    backend: "dev",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      for (const name of [CLUB, PROMO]) rmSync(join(root, "design", "components", `${name}.json`), { force: true });
      writeSpec(ctx, MOCKUP, {
        title: "Custom sections",
        pages: [
          {
            id: "home",
            title: "Home",
            tree: [
              { id: "club", type: "Composition", options: { tree: CLUB_TREE } },
              { id: "promo", type: "sketch", options: { html: "<div>Spring promo</div>", height: 120 } },
            ],
          },
        ],
      });
      await compiledPages(ctx, MOCKUP, 1);
      const admin = await ctx.tab("admin");
      await admin.signIn("admin");
      const page = admin.page;
      await page.goto(new URL(`/mockup?name=${MOCKUP}&page=home`, page.url()).href);
      const before = await until(() => frameText(page), (text) => /club members/i.test(text));
      await page.locator('[data-dms-mockup-panel-tab="layers"]').click();
      const spec = () => ctx.api("GET the spec", { method: "GET", path: `/api/mockup/${MOCKUP}/spec` });
      const nodeOf = (/** @type {unknown} */ body, /** @type {number} */ index) =>
        fieldOf(itemsOf(fieldOf(itemsOf(fieldOf(fieldOf(body, "spec"), "pages"))[0], "tree"))[index], "options");

      await convert(page, "/pages/0/tree/0", CLUB);
      const converted = await until(spec, (answer) => fieldOf(nodeOf(answer.body, 0), "uses") === CLUB);
      const file = join(root, "design", "components", `${CLUB}.json`);
      const definition = existsSync(file) ? parseJson(readFileSync(file, "utf8")) : undefined;
      const after = await until(() => frameText(page), (text) => /club members/i.test(text) && /gold tier/i.test(text));
      await ctx.verify("the composed section became a reusable component, drawn as before", [
        ctx.equal("the block now uses the component", nodeOf(converted.body, 0), { uses: CLUB }),
        ctx.equal("its tree moved to design/components", fieldOf(definition, "tree"), CLUB_TREE),
        ctx.holds("the preview drew it before", /club members/i.test(before), before),
        ctx.holds("the preview draws it the same after", /club members/i.test(after) && /gold tier/i.test(after), after),
      ], { critical: true });

      await convert(page, "/pages/0/tree/1", PROMO);
      const linked = await until(spec, (answer) => fieldOf(fieldOf(nodeOf(answer.body, 1), "component"), "name") === PROMO);
      const named = await page.locator("[data-dms-mockup-component]").innerText();
      const warningsOf = async () => {
        const state = await ctx.api("GET the mockup", { method: "GET", path: `/api/mockup/${MOCKUP}` });
        return itemsOf(fieldOf(state.body, "warnings")).map((warning) => String(fieldOf(warning, "message")));
      };
      const waitsForDefinition = (/** @type {string[]} */ texts) => texts.some((text) => text.includes(PROMO) && text.includes("does not define yet"));
      const warnings = await until(warningsOf, waitsForDefinition);
      await ctx.verify("the custom zone is linked to the component it becomes, which waits for its definition", [
        ctx.equal("the zone keeps its markup", fieldOf(nodeOf(linked.body, 1), "html"), "<div>Spring promo</div>"),
        ctx.holds("the inspector names the component", named.includes(PROMO), named),
        ctx.holds("the spec warns the component has no definition yet", waitsForDefinition(warnings), warnings.join(" | ")),
        ctx.holds("no definition was written for the zone", !existsSync(join(root, "design", "components", `${PROMO}.json`)), PROMO),
      ]);

      const catalog = await withBridge(ctx, async (session) => {
        const index = parseJson(toolText(await session.call("builder_catalog")).text);
        const detail = parseJson(toolText(await session.call("builder_catalog", { components: [CLUB] })).text);
        return { index, detail };
      });
      const listed = itemsOf(fieldOf(catalog.index, "components")).find((entry) => fieldOf(entry, "name") === CLUB);
      const [contract] = itemsOf(fieldOf(catalog.detail, "components"));
      await ctx.verify("builder_catalog lists the new component and answers its contract", [
        ctx.holds("the index lists it", listed !== undefined, JSON.stringify(fieldOf(catalog.index, "components"))),
        ctx.equal("its contract names the atoms it draws", fieldOf(contract, "atoms"), ["DmsCardPanel", "DmsSectionHeader", "DmsStatusPill"]),
        ctx.equal("its contract gives the block that places it", fieldOf(contract, "instance"), { type: "Composition", options: { uses: CLUB } }),
      ]);
    },
  },
];
