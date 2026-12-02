import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const HOME = "/examples/overview";
const BEFORE = "#123456";
const AFTER = "#abcdef";
const REPAINT_TIMEOUT_MS = 10_000;
const SKETCH_MOCKUP = "sketch-accent";
const PREVIEW_PATH = "/dms-preview";
/** The accent of each round, one after the other, so every edit changes it. */
const ACCENTS = ["#b8481f", "#2f6f3e"];
const ROUNDS = 10;
/** B3: a change to design/ shows in an open sketch in under a second. */
const SKETCH_BUDGET_MS = 1_000;
const POLL_MS = 10;
/** The first draw of the viewer in a cold development server compiles its pages. */
const FIRST_DRAW_TIMEOUT_MS = 60_000;

function cardSurface() {
  return getComputedStyle(document.documentElement)
    .getPropertyValue("--ui-bg")
    .trim();
}

/** @param {string} hex */
function colorToken(hex) {
  const components = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  return { $type: "color", $value: { colorSpace: "srgb", components, hex } };
}

/**
 * @param {string} root
 * @param {Record<string, unknown>} tokens
 */
function writeTokens(root, tokens) {
  /** @param {string} path @param {unknown} value */
  const write = (path, value) => {
    const file = join(root, "design", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  };
  write("theme.json", { resolver: "tokens/design.resolver.json" });
  write("tokens/design.resolver.json", {
    version: "2025.10",
    modifiers: {
      theme: {
        default: "light",
        contexts: { light: [{ $ref: "light.tokens.json" }], dark: [] },
      },
    },
    resolutionOrder: [{ $ref: "#/modifiers/theme" }],
  });
  write("tokens/light.tokens.json", tokens);
}

/**
 * @param {string} root
 * @param {string} hex
 */
function writeDesign(root, hex) {
  writeTokens(root, { ui: { bg: colorToken(hex) } });
}

/**
 * The project's primary palette with the steps the dashboard's accent reads, 400 in dark and 700 in light, set to `hex`.
 *
 * @param {string} root
 * @param {string} hex
 */
function writeAccent(root, hex) {
  writeTokens(root, { color: { dms: { 400: colorToken(hex), 700: colorToken(hex) } } });
}

/**
 * The accent the preview document shows and the one the sketch's frame reads, under its public name and its alias,
 * with the style of the value the sketch marks as sample data; undefined for a frame that is not drawn yet.
 *
 * @param {import("playwright-core").Page} page
 */
async function readAccents(page) {
  const preview = page.frames().find((frame) => frame.url().includes(PREVIEW_PATH));
  const sketch = preview?.childFrames().find((frame) => frame.url() === "about:srcdoc");
  if (!preview || !sketch) return undefined;
  try {
    const dashboard = await preview.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ui-primary").trim());
    const frame = await sketch.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const sample = document.querySelector("[data-fixture]");
      return {
        primary: root.getPropertyValue("--ui-primary").trim(),
        alias: root.getPropertyValue("--sketch-accent").trim(),
        sample: sample ? getComputedStyle(sample).textDecorationStyle : "",
      };
    });
    return { dashboard, ...frame };
  } catch {
    return undefined;
  }
}

/**
 * @param {number[]} values
 * @param {number} rank
 */
function percentile(values, rank) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil((rank / 100) * sorted.length) - 1)] ?? Number.NaN;
}

/**
 * Edits the accent to `hex` and answers how long the preview document and the sketch's frame took to show it.
 *
 * @param {import("playwright-core").Page} page
 * @param {string} root
 * @param {string} hex
 */
async function timeAccentEdit(page, root, hex) {
  const startedAt = Date.now();
  writeAccent(root, hex);
  /** @type {number | undefined} */
  let dashboardAt;
  for (;;) {
    const accents = await readAccents(page);
    const now = Date.now() - startedAt;
    if (accents?.dashboard === hex) dashboardAt ??= now;
    if (accents?.primary === hex && accents.alias === hex) return { dashboard: dashboardAt ?? now, sketch: now };
    if (now > REPAINT_TIMEOUT_MS) return { dashboard: dashboardAt ?? Number.NaN, sketch: Number.NaN };
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** The project's design system in `design/`, which the dashboard compiles over the DMS default. */
export const journeys = [
  {
    id: "a-token-edited-in-design-repaints-the-dashboard",
    frontend: "dev",
    title: "a token edited in the project's design/ repaints the open dashboard without a reload, and the server HTML of the next load already carries it",
    entryPoint: "design/tokens/light.tokens.json, edited while ajs dms dev serves the dashboard",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      writeDesign(root, BEFORE);
      try {
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(HOME);
        await ctx.verify("the dashboard opens with the card surface the project's design/ sets", [ctx.equal("--ui-bg", await tab.page.evaluate(cardSurface), BEFORE)], {
          critical: true,
        });
        await tab.page.evaluate(() => {
          document.documentElement.dataset.designEdit = "open";
        });
        writeDesign(root, AFTER);
        const repainted = await tab.page
          .waitForFunction((hex) => getComputedStyle(document.documentElement).getPropertyValue("--ui-bg").trim() === hex, AFTER, { timeout: REPAINT_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("editing the token repaints the open page, with no reload", [
          ctx.holds("--ui-bg follows the edit", repainted, await tab.page.evaluate(cardSurface)),
          ctx.equal("the page is still the document it opened", await tab.page.evaluate(() => document.documentElement.dataset.designEdit), "open"),
        ]);
        const scriptless = await ctx.browser.newContext({
          javaScriptEnabled: false,
          baseURL: ctx.state.webUrl,
          storageState: await tab.page.context().storageState(),
        });
        try {
          const page = await scriptless.newPage();
          await page.goto(HOME);
          await ctx.verify("the server HTML of the next load carries the edited token before any script runs", [ctx.equal("--ui-bg without JavaScript", await page.evaluate(cardSurface), AFTER)]);
        } finally {
          await scriptless.close();
        }
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
      }
    },
  },
  {
    id: "an-accent-edited-in-design-reaches-an-open-sketch",
    frontend: "dev",
    backend: "dev",
    title: "an accent edited in the project's design/ reaches the frame of a sketch open in the mockup viewer, under its public name and its --sketch-* alias, in under a second, with no reload",
    entryPoint: "design/tokens/light.tokens.json, edited while a sketch reading var(--ui-primary) is open in /mockup",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      writeAccent(root, ACCENTS[1]);
      writeSpec(ctx, SKETCH_MOCKUP, {
        title: "Sketch accent",
        pages: [
          {
            id: "home",
            title: "Home",
            tree: [
              {
                type: "sketch",
                id: "accent",
                options: {
                  html: '<p class="a">Gold members <b data-fixture>1,687</b></p>',
                  css: ".a{color:var(--ui-primary);border:2px solid var(--sketch-accent)}",
                },
              },
            ],
          },
        ],
      });
      try {
        await ctx.verify("the backend compiles the mockup holding the sketch", [ctx.equal("compiled pages", await compiledPages(ctx, SKETCH_MOCKUP, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${SKETCH_MOCKUP}&page=home`);
        let drawn = await readAccents(tab.page);
        for (const deadline = Date.now() + FIRST_DRAW_TIMEOUT_MS; drawn?.primary !== ACCENTS[1] && Date.now() < deadline; ) {
          await new Promise((resolve) => setTimeout(resolve, POLL_MS));
          drawn = await readAccents(tab.page);
        }
        await ctx.verify(
          "the sketch's frame reads the accent design/ sets, under its public name and its alias, and marks the sample value",
          [
            ctx.equal("--ui-primary in the frame", drawn?.primary, ACCENTS[1]),
            ctx.equal("--sketch-accent in the frame", drawn?.alias, ACCENTS[1]),
            ctx.equal("the data-fixture value's underline", drawn?.sample, "dotted"),
          ],
          { critical: true },
        );
        await tab.page.evaluate(() => {
          document.documentElement.dataset.designEdit = "open";
        });
        const rounds = [];
        for (let round = 0; round < ROUNDS; round += 1) {
          rounds.push(await timeAccentEdit(tab.page, root, ACCENTS[round % 2] ?? ACCENTS[0]));
        }
        const sketch = rounds.map((round) => round.sketch);
        const summary = {
          rounds,
          sketchMedianMs: percentile(sketch, 50),
          sketchP90Ms: percentile(sketch, 90),
          sketchMaxMs: Math.max(...sketch),
          dashboardMedianMs: percentile(rounds.map((round) => round.dashboard), 50),
          frameAfterDashboardMedianMs: percentile(rounds.map((round) => round.sketch - round.dashboard), 50),
        };
        writeFileSync(join(ctx.folder, "timings.json"), `${JSON.stringify(summary, null, 2)}\n`);
        await ctx.verify("every edit of the accent reaches the open sketch in under a second, in the same document", [
          ctx.holds(`each of ${ROUNDS} edits shows in the sketch's frame within ${SKETCH_BUDGET_MS} ms`, sketch.every((ms) => ms < SKETCH_BUDGET_MS), JSON.stringify(summary)),
          ctx.equal("the viewer is still the document it opened", await tab.page.evaluate(() => document.documentElement.dataset.designEdit), "open"),
        ]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", SKETCH_MOCKUP), { recursive: true, force: true });
      }
    },
  },
];
