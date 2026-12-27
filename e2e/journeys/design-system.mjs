import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fieldOf } from "../mcp-bridge.mjs";
import { fieldOnDisk, writeLightToken, writeRadius } from "./design-system/disk.mjs";
import { MODE_TIMEOUT_MS, openDesignMode, status } from "./design-system/mode.mjs";
import { compiledPages, writeSpec } from "./mockups/spec.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

const HOME = "/examples/overview";
const BEFORE = "#123456";
const AFTER = "#abcdef";
const REPAINT_TIMEOUT_MS = 10_000;

function cardSurface() {
  return getComputedStyle(document.documentElement)
    .getPropertyValue("--ui-bg")
    .trim();
}

const GROUPS = ["brand", "logos", "colours", "shape", "style", "typography"];
const SEED = "#0a7fc0";
const INSPECTOR = ["logo", "seed", "roles", "neutral", "fonts", "vision-field"];

/**
 * The palette `design/theme.json` points the secondary role at, or null when there is no file.
 *
 * @param {string} root
 */
function secondaryOnDisk(root) {
  const file = join(root, "design", "theme.json");
  return existsSync(file) ? fieldOf(fieldOf(JSON.parse(readFileSync(file, "utf8")), "roles"), "secondary") : null;
}

/**
 * The palette primary points at, and the colour design/theme.json keeps for it.
 *
 * @param {string} root
 */
function seedOnDisk(root) {
  const seeds = fieldOf(fieldOf(fieldOnDisk(root, "theme.json", "$extensions"), "com.antelopejs.dms"), "seeds");
  return {
    primary: fieldOf(fieldOnDisk(root, "theme.json", "roles"), "primary") ?? null,
    hex: fieldOf(fieldOf(seeds, "primary"), "color") ?? null,
  };
}

/** @param {string} sampleSelector */
function studioCorners(sampleSelector) {
  /** @param {string} selector */
  const corner = (selector) => {
    const element = document.querySelector(selector);
    return element ? Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) : Number.NaN;
  };
  return {
    modesTrack: corner("[data-dms-mockup-mode-switch]"),
    build: corner("[data-dms-mockup-build]"),
    sample: corner(sampleSelector),
  };
}

const CANVAS_BUTTON = "[data-dms-workshop-sample='button:primary-default:rest'] > *";
const ROOT_FONT_PX = 16;
const PROJECT_RADII_REM = [0, 0.5];
const DMS_RADIUS_UNIT_PX = ROOT_FONT_PX / 3;
const CORNER_TOLERANCE_PX = 0.05;

/**
 * @param {number} drawn
 * @param {number} expected
 */
const isCorner = (drawn, expected) => Math.abs(drawn - expected) < CORNER_TOLERANCE_PX;

/** The project's design system in `design/`, which the dashboard compiles over the DMS default. */
export const journeys = [
  {
    id: "the-editor-chrome-keeps-the-dms-radius",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's own controls keep the DMS default corner radius over a project radius of 0 and of 0.5rem, while the samples on its canvas take the project's",
    entryPoint: "/studio/<mockup>, Design system tab, over a design/ that sets ui.radius",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "chrome-radius";
      writeSpec(ctx, name, { title: "Chrome radius", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        for (const rem of PROJECT_RADII_REM) {
          writeRadius(root, rem);
          await tab.goto(`/studio/${name}?page=home`);
          await openDesignMode(tab.page);
          const unit = rem * ROOT_FONT_PX;
          await tab.page
            .waitForFunction(
              ({ selector, expected, tolerance }) => {
                const sample = document.querySelector(selector);
                return sample !== null && Math.abs(Number.parseFloat(getComputedStyle(sample).borderTopLeftRadius) - expected) < tolerance;
              },
              { selector: CANVAS_BUTTON, expected: 1.5 * unit, tolerance: CORNER_TOLERANCE_PX },
              { timeout: MODE_TIMEOUT_MS },
            )
            .catch(() => undefined);
          const corners = await tab.page.evaluate(studioCorners, CANVAS_BUTTON);
          await ctx.verify(`at a project radius of ${rem}rem, the canvas draws it and the editor's controls keep the DMS default's (a Studio restyled by the project's design fails it)`, [
            ctx.holds("the button on the canvas takes the project's radius", isCorner(corners.sample, 1.5 * unit), JSON.stringify(corners)),
            ctx.holds("the mode switch's track keeps the DMS radius", isCorner(corners.modesTrack, 2 * DMS_RADIUS_UNIT_PX), JSON.stringify(corners)),
            ctx.holds("the Build button keeps the DMS radius", isCorner(corners.build, 1.5 * DMS_RADIUS_UNIT_PX), JSON.stringify(corners)),
          ]);
        }
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
  {
    id: "a-token-edited-in-design-repaints-the-dashboard",
    frontend: "dev",
    title: "a token edited in the project's design/ repaints the open dashboard without a reload, and the server HTML of the next load already carries it",
    entryPoint: "design/tokens/light.tokens.json, edited while ajs dms dev serves the dashboard",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      writeLightToken(root, BEFORE);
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
        writeLightToken(root, AFTER);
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
    id: "design-system-mode-edits-a-role-with-undo-and-redo",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Design system tab shows every group of the design system and writes a role's palette to design/ at once, and undo and redo take it back and again",
    entryPoint: "/studio/<mockup>, Design system tab",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "design-mode";
      writeSpec(ctx, name, { title: "Design mode", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/studio/${name}?page=home`);
        await openDesignMode(tab.page);
        const shown = await tab.page.evaluate(
          ({ inspector }) => ({
            groups: [...document.querySelectorAll("[data-dms-design-board] [data-dms-design-group]")].map((group) => group.getAttribute("data-dms-design-group")),
            roles: document.querySelectorAll("[data-dms-design-role-card]").length,
            inspector: inspector.filter((part) => document.querySelector(`[data-dms-design-${part}]`)),
          }),
          { inspector: INSPECTOR },
        );
        await ctx.verify(
          "the Design system tab draws every group of the design system on its board and the Simple settings",
          [ctx.equal("board groups", shown.groups.join(), GROUPS.join()), ctx.equal("role cards", shown.roles, 7), ctx.equal("inspector sections", shown.inspector.join(), INSPECTOR.join())],
          { critical: true },
        );

        await tab.page.locator('[data-dms-design-role-row="secondary"] button[aria-controls="dms-design-role-secondary"]').click();
        await tab.page.locator('[data-dms-design-role-row="secondary"] [data-dms-design-palette="rose"]').click();
        const written = await status(tab.page, "Written");
        await ctx.verify("picking a palette for a role writes it to design/theme.json", [ctx.holds("the status says written", written, "status"), ctx.equal("roles.secondary", secondaryOnDisk(root), "rose")]);

        await tab.page.locator("[data-dms-canvas-undo]:visible").click();
        const undone = await status(tab.page, "Undone");
        await ctx.verify("undo takes the role back", [ctx.holds("the status says undone", undone, "status"), ctx.equal("roles.secondary", secondaryOnDisk(root), undefined)]);

        await tab.page.keyboard.press("Control+Shift+Z");
        const redone = await status(tab.page, "Written");
        await ctx.verify("redo writes it again", [ctx.holds("the status says written", redone, "status"), ctx.equal("roles.secondary", secondaryOnDisk(root), "rose")]);

        await tab.page.locator("[data-dms-design-seed] input").fill(SEED);
        await tab.page.locator("[data-dms-design-seed] input").press("Enter");
        await ctx.verify("typing the seed colour writes nothing", [ctx.equal("design/ while typing", seedOnDisk(root), { primary: null, hex: null })]);

        await tab.page.locator("[data-dms-design-seed-apply]").click();
        await tab.page.locator("[data-dms-design-seed-confirm]:enabled").click({ timeout: MODE_TIMEOUT_MS });
        const seeded = await status(tab.page, "Written to design/: seed colour");
        await ctx.verify("applying the seed colour from its dialog writes it to design/", [ctx.holds("the status says the seed colour was written", seeded, "status"), ctx.equal("design/ after the apply", seedOnDisk(root), { primary: "seed", hex: SEED })]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
];
