import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fieldOf, isRecord, itemsOf, parseJson, textOf, toolText, withBridge } from "../mcp-bridge.mjs";
import { operation, rebuild } from "./builder.mjs";
import { compiledPages } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const MOCKUP = "loyalty-scenario";
const COMPONENT = "loyalty-banner";
const PREVIEW_PATH = "/dms-preview";
const WAIT_MS = 60_000;
const POLL_MS = 250;
const HEX = /#[0-9a-f]{3,8}\b/i;

/** The custom section of the scenario, composed from registry atoms as an agent with the design context writes it. */
const LOYALTY_TREE = {
  component: "DmsCardPanel",
  props: { title: "Loyalty programme" },
  children: [
    {
      component: "DmsHStack",
      props: { spacing: "8px" },
      children: [
        { component: "DmsEyebrowLabel", props: { label: "1,658 customers", tone: "primary" } },
        { component: "DmsStatusPill", props: { label: "Gold", tone: "warning" } },
      ],
    },
    {
      component: "DmsMeterBar",
      props: {
        label: "Tiers",
        legend: true,
        segments: [
          { value: 79, label: "Bronze" },
          { value: 19, tone: "soft", label: "Silver" },
          { value: 2, tone: "neutral", label: "Gold" },
        ],
      },
    },
  ],
};

/** @param {string} id @param {string} title @param {unknown[]} tree */
const page = (id, title, tree) => ({ id, title, description: `The shop's ${title.toLowerCase()}.`, tree });

const KPI = (/** @type {string} */ title) => ({ type: "KpiCard", options: { title } });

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

/** The text a document shows and the colour its `--ui-primary` paints, as `r,g,b`, whatever colour space declares it. */
const PAINTED = () => {
      const value = getComputedStyle(document.documentElement).getPropertyValue("--ui-primary").trim();
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const pen = canvas.getContext("2d", { willReadFrequently: true });
      if (!pen || !value) return { text: document.body.innerText, primary: "" };
      pen.fillStyle = value;
      pen.fillRect(0, 0, 1, 1);
      return { text: document.body.innerText, primary: pen.getImageData(0, 0, 1, 1).data.slice(0, 3).join(",") };
    };

/**
 * `#rrggbb` as `r,g,b`.
 *
 * @param {string} hex
 */
const rgbOf = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).join(",");

/**
 * Whether two `r,g,b` colours are the same within the rounding of a colour space conversion.
 *
 * @param {string} painted
 * @param {string} hex
 */
const paints = (painted, hex) => {
  const [left, right] = [painted, rgbOf(hex)].map((rgb) => rgb.split(",").map(Number));
  return painted !== "" && (left ?? []).every((channel, at) => Math.abs(channel - (right?.[at] ?? Number.NaN)) <= 2);
};

/**
 * The text and the primary colour the mockup viewer's preview frame draws.
 *
 * @param {import("playwright-core").Page} viewer
 */
async function previewOf(viewer) {
  const frame = viewer.frames().find((candidate) => candidate.url().includes(PREVIEW_PATH));
  if (!frame) return { text: "", primary: "" };
  return frame
    .evaluate(PAINTED)
    .catch(() => ({ text: "", primary: "" }));
}

/**
 * The text and the primary colour a dashboard page draws.
 *
 * @param {import("playwright-core").Page} tab
 */
const pageOf = (tab) =>
  tab
    .evaluate(PAINTED)
    .catch(() => ({ text: "", primary: "" }));

/**
 * @param {import("../mcp-bridge.mjs").Session} session
 * @param {string} name
 * @param {Record<string, unknown>} args
 */
async function json(session, name, args) {
  const answer = toolText(await session.call(name, args));
  return { isError: answer.isError, body: parseJson(answer.text), text: answer.text };
}

/**
 * @param {Ctx} ctx
 */
async function mockupState(ctx) {
  const state = await ctx.api(`GET the ${MOCKUP} mockup`, { method: "GET", path: `/api/mockup/${MOCKUP}` });
  return {
    answer: state,
    issues: itemsOf(fieldOf(state.body, "issues")).map((issue) => textOf(fieldOf(issue, "message"))),
    warnings: itemsOf(fieldOf(state.body, "warnings")).map((warning) => textOf(fieldOf(warning, "message"))),
  };
}


/** The scenario's spec node that places the reusable component. */
const INSTANCE = { id: "loyalty", type: "Composition", options: { uses: COMPONENT } };

/**
 * Sets the brand through design_update and answers the light primary design_get compiles.
 *
 * @param {Ctx} ctx
 * @param {string} root
 */
async function setBrand(ctx, root) {
  const brand = await withBridge(ctx, async (session) => {
    const updated = await json(session, "design_update", {
      action: "Set the Maison Ocre brand",
      theme: { brand: { name: "Maison Ocre" }, roles: { primary: "orange" } },
      vision: "Warm and calm: orange accents on quiet neutrals.",
    });
    const read = await json(session, "design_get", { variables: ["--ui-primary"] });
    return { updated, values: fieldOf(fieldOf(fieldOf(fieldOf(read.body, "data"), "compiled"), "values"), "light") };
  });
  const primary = textOf(fieldOf(brand.values, "--ui-primary"));
  await ctx.verify("design_update writes the brand to design/ and design_get compiles it over the DMS default", [
    ctx.equal("design_update answers ok", fieldOf(brand.updated.body, "ok"), true),
    ctx.holds("design/theme.json exists", existsSync(join(root, "design", "theme.json")), root),
    ctx.holds("the compiled light primary is a colour", HEX.test(primary), JSON.stringify(brand.values)),
  ], { critical: true });
  return primary;
}

/**
 * Writes the shop mockup with the custom section on Customers, composed from registry atoms.
 *
 * @param {Ctx} ctx
 */
async function writeMockup(ctx) {
  const written = await withBridge(ctx, (session) =>
    json(session, "mockup_write_spec", {
      mockup: MOCKUP,
      summary: "Customers, Orders and Products, with the loyalty programme on Customers",
      spec: {
        version: 1,
        title: "Shop",
        pages: [
          page("customers", "Customers", [{ id: "loyalty", type: "Composition", options: { tree: LOYALTY_TREE } }, KPI("Customers")]),
          page("orders", "Orders", [KPI("Orders")]),
          page("products", "Products", [KPI("Products")]),
          page("loyalty", "Loyalty", []),
        ],
      },
    }),
  );
  const compiled = await compiledPages(ctx, MOCKUP, 4);
  const state = await mockupState(ctx);
  await ctx.verify("the custom section is composed from registry atoms, with no unknown variable and no issue", [
    ctx.equal("mockup_write_spec answers ok", fieldOf(written.body, "ok"), true),
    ctx.equal("pages", compiled, 4),
    ctx.status(state.answer, 200),
    ctx.equal("no issue", state.issues, []),
    ctx.equal("no warning", state.warnings, []),
  ], { critical: true });
}

/**
 * Makes the section reusable through mockup_convert_to_component, then places it on Orders and Loyalty; answers the definition.
 *
 * @param {Ctx} ctx
 * @param {import("playwright-core").Page} editor
 * @param {string} definitionFile
 * @param {string} primary
 */
async function convertAndReuse(ctx, editor, definitionFile, primary) {
  const conversion = await withBridge(ctx, (session) =>
    json(session, "mockup_convert_to_component", { mockup: MOCKUP, path: "/pages/0/tree/0", name: COMPONENT }),
  );
  const spec = () => ctx.api("GET the spec", { method: "GET", path: `/api/mockup/${MOCKUP}/spec` });
  const firstOptions = (/** @type {unknown} */ body) =>
    fieldOf(itemsOf(fieldOf(itemsOf(fieldOf(fieldOf(body, "spec"), "pages"))[0], "tree"))[0], "options");
  const converted = await until(spec, (answer) => fieldOf(firstOptions(answer.body), "uses") === COMPONENT);
  const definition = existsSync(definitionFile) ? parseJson(readFileSync(definitionFile, "utf8")) : undefined;
  await ctx.verify("mockup_convert_to_component makes the section a reusable component in design/components, in Safe mode", [
    ctx.equal("mockup_convert_to_component answers ok", fieldOf(conversion.body, "ok"), true),
    ctx.equal("the Customers block uses it", firstOptions(converted.body), { uses: COMPONENT }),
    ctx.equal("its tree is the section's", fieldOf(definition, "tree"), LOYALTY_TREE),
  ], { critical: true });

  const reused = await withBridge(ctx, (session) =>
    json(session, "mockup_patch_spec", {
      mockup: MOCKUP,
      patch: [
        { op: "add", path: "/pages/1/tree/0", value: INSTANCE },
        { op: "add", path: "/pages/3/tree/0", value: INSTANCE },
      ],
    }),
  );
  await editor.goto(new URL(`/studio/${MOCKUP}?page=orders`, editor.url()).href);
  const onOrders = await until(() => previewOf(editor), (preview) => /loyalty programme/i.test(preview.text));
  await ctx.verify("the component is reused on Orders and Loyalty, and Orders draws it", [
    ctx.equal("mockup_patch_spec answers ok", fieldOf(reused.body, "ok"), true),
    ctx.holds("Orders draws the section", /loyalty programme/i.test(onOrders.text), onOrders.text.slice(0, 200)),
    ctx.holds("Orders paints it in the brand's primary", paints(onOrders.primary, primary), `${onOrders.primary} vs ${primary}`),
  ], { critical: true });
  return isRecord(definition) ? definition : {};
}

/**
 * Builds a live page that uses the component, compiles the project, and answers the route the runtime serves it at.
 *
 * @param {Ctx} ctx
 * @param {string} name
 */
async function buildPage(ctx, name) {
  const built = await withBridge(ctx, async (session) => {
    const listed = await json(session, "builder_list_pages", {});
    const refs = itemsOf(fieldOf(listed.body, "categories")).map((entry) => textOf(fieldOf(entry, "ref")));
    const [category = ""] = refs.toSorted((left, right) => left.split("/").length - right.split("/").length);
    return operation(session, "builder_compose_page", {
      create: { name, displayName: "Loyalty", category },
      blocks: [{ name: "loyalty", type: "Composition", config: { uses: COMPONENT } }],
    });
  });
  const compiled = await rebuild(ctx);
  const served = await withBridge(ctx, (session) => json(session, "list_pages", {}));
  const route = itemsOf(served.body).map((entry) => textOf(fieldOf(entry, "path"))).find((path) => path.endsWith(`/${name}`)) ?? "";
  await ctx.verify("builder_compose_page builds a live page that uses the component", [
    ctx.holds("builder_compose_page answers ok", built.ok, built.raw.slice(0, 400)),
    ctx.holds("the project compiles", compiled.passed, compiled.output),
    ctx.holds("the runtime serves the page", route !== "", served.text.slice(0, 400)),
  ], { critical: true });
  return route;
}

/**
 * Checks the built page draws the component in the brand, and page_verify pairs it with the mockup.
 *
 * @param {Ctx} ctx
 * @param {import("playwright-core").Page} live
 * @param {string} route
 * @param {string} primary
 */
async function verifyBuilt(ctx, live, route, primary) {
  const shown = await until(() => pageOf(live), (drawn) => /loyalty programme/i.test(drawn.text));
  const verified = await withBridge(ctx, (session) =>
    json(session, "page_verify", { page: route, mockup: MOCKUP, mockupPage: "loyalty", viewports: ["desktop"] }),
  );
  const [report] = itemsOf(fieldOf(verified.body, "pages"));
  const pairs = itemsOf(fieldOf(fieldOf(fieldOf(report, "render"), "mockup"), "blocks"));
  await ctx.verify("the built page draws the component in the brand, and page_verify pairs it with the mockup", [
    ctx.holds("the live page draws the section", /loyalty programme/i.test(shown.text), shown.text.slice(0, 200)),
    ctx.holds("the live page paints the brand's primary", paints(shown.primary, primary), `${shown.primary} vs ${primary}`),
    ctx.holds("page_verify passes the page", fieldOf(report, "ok") === true, JSON.stringify(fieldOf(report, "failures"))),
    ctx.holds("every mockup block is matched", pairs.length > 0 && pairs.every((pair) => fieldOf(pair, "status") === "matched"), JSON.stringify(pairs)),
  ]);
}

/**
 * Edits the definition once and changes the brand once: the mockup and the built page follow both.
 *
 * @param {Ctx} ctx
 * @param {{ editor: import("playwright-core").Page, live: import("playwright-core").Page }} tabs
 * @param {{ file: string, definition: Record<string, unknown>, primary: string }} design
 */
async function followEdits(ctx, { editor, live }, { file, definition, primary }) {
  const edited = { ...definition, tree: { ...LOYALTY_TREE, props: { title: "Club members" } } };
  writeFileSync(file, JSON.stringify(edited));
  const followed = await until(() => previewOf(editor), (preview) => /club members/i.test(preview.text));
  await live.reload();
  const liveAfter = await until(() => pageOf(live), (shown) => /club members/i.test(shown.text));
  await ctx.verify("one edit of the definition reaches the mockup and the built page", [
    ctx.holds("the mockup's Orders follows", /club members/i.test(followed.text), followed.text.slice(0, 200)),
    ctx.holds("the built page follows", /club members/i.test(liveAfter.text), liveAfter.text.slice(0, 200)),
  ]);

  const rebrand = await withBridge(ctx, async (session) => {
    await json(session, "design_update", { action: "Move the brand to sage", theme: { roles: { primary: "emerald" } } });
    const read = await json(session, "design_get", { variables: ["--ui-primary"] });
    return textOf(fieldOf(fieldOf(fieldOf(fieldOf(fieldOf(read.body, "data"), "compiled"), "values"), "light"), "--ui-primary"));
  });
  await live.reload();
  const liveRebranded = await until(() => pageOf(live), (shown) => paints(shown.primary, rebrand));
  const mockupRebranded = await until(() => previewOf(editor), (preview) => paints(preview.primary, rebrand));
  await ctx.verify("one change of the brand reaches the mockup and the built page, with the component untouched", [
    ctx.holds("the brand changed", rebrand !== primary && HEX.test(rebrand), `${primary} -> ${rebrand}`),
    ctx.holds("the built page paints the new primary", paints(liveRebranded.primary, rebrand), `${liveRebranded.primary} vs ${rebrand}`),
    ctx.holds("the mockup paints the new primary", paints(mockupRebranded.primary, rebrand), `${mockupRebranded.primary} vs ${rebrand}`),
    ctx.equal("the definition is the one written before", parseJson(readFileSync(file, "utf8")), edited),
  ]);
}

/** The 20/11 scenario replayed on the design system: brand, mockup, custom section, reusable component, build, and the component reused. */
export const journeys = [
  {
    id: "design-system-brand-mockup-to-reused-component",
    title: "a brand set through design_update reaches the mockup; a custom section composed from registry atoms becomes a reusable component through mockup_convert_to_component, is reused on a second page, is built into a live page, and every place follows one edit of its definition and one change of the brand, with no file touched by hand",
    entryPoint: `design_update, mockup_write_spec, /studio/${MOCKUP}, mockup_convert_to_component, mockup_patch_spec, builder_compose_page, page_verify`,
    frontend: "dev",
    backend: "dev",
    last: true,
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const file = join(root, "design", "components", `${COMPONENT}.json`);
      rmSync(file, { force: true });
      try {
        const primary = await setBrand(ctx, root);
        await writeMockup(ctx);
        const admin = await ctx.tab("admin");
        await admin.signIn("admin");
        const editor = admin.page;
        await editor.goto(new URL(`/studio/${MOCKUP}?page=customers`, editor.url()).href);
        const drawn = await until(() => previewOf(editor), (preview) => /loyalty programme/i.test(preview.text) && paints(preview.primary, primary));
        await ctx.verify("the mockup draws the section in the brand's primary", [
          ctx.holds("the preview draws the section", /loyalty programme/i.test(drawn.text), drawn.text.slice(0, 200)),
          ctx.holds("the preview paints the brand's primary", paints(drawn.primary, primary), `${drawn.primary} vs ${primary}`),
        ], { critical: true });
        const definition = await convertAndReuse(ctx, editor, file, primary);
        const route = await buildPage(ctx, `loyalty-${Date.now().toString(36)}`);
        const live = await admin.page.context().newPage();
        await live.goto(new URL(route, editor.url()).href);
        await verifyBuilt(ctx, live, route, primary);
        await followEdits(ctx, { editor, live }, { file, definition, primary });
        await live.close();
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", MOCKUP), { recursive: true, force: true });
      }
    },
  },
];
