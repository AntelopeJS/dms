import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fieldOf } from "../mcp-bridge.mjs";
import { fieldOnDisk, writeRadius } from "./design-system/disk.mjs";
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

/**
 * @param {string} root
 * @param {string} hex
 */
function writeDesign(root, hex) {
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
  const components = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  write("tokens/light.tokens.json", {
    ui: { bg: { $type: "color", $value: { colorSpace: "srgb", components, hex } } },
  });
}

const MODE_TIMEOUT_MS = 30_000;
const GROUPS = ["brand", "colours", "shape", "typography", "components"];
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
 * @param {string} root
 */
function seedOnDisk(root) {
  return {
    primary: fieldOf(fieldOnDisk(root, "theme.json", "roles"), "primary") ?? null,
    hex: fieldOf(fieldOf(fieldOf(fieldOf(fieldOnDisk(root, "tokens/base.tokens.json", "color"), "seed"), "500"), "$value"), "hex") ?? null,
  };
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string[]} hexes
 * @param {boolean} release
 */
const dragSeed = (page, hexes, release) =>
  page.evaluate(
    ({ steps, letGo }) => {
      const picker = document.querySelector("[data-dms-design-seed-picker]");
      if (!(picker instanceof HTMLInputElement)) throw new Error("no seed picker");
      for (const hex of steps) {
        picker.value = hex;
        picker.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (letGo) picker.dispatchEvent(new Event("change", { bubbles: true }));
    },
    { steps: hexes, letGo: release },
  );

/**
 * Opens the editor's Design system mode, its board shown.
 *
 * @param {import("@playwright/test").Page} page
 */
async function openDesignMode(page) {
  await page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Design system" }).click();
  await page.waitForSelector("[data-dms-design-board]", { timeout: MODE_TIMEOUT_MS });
}

/**
 * Waits until the inspector's status line starts with `prefix`.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} prefix
 */
const status = (page, prefix) =>
  page
    .waitForFunction((start) => document.querySelector("[data-dms-design-status]")?.textContent?.trim().startsWith(start), prefix, { timeout: MODE_TIMEOUT_MS })
    .then(
      () => true,
      () => false,
    );

/** The corners of the editor's own controls, in px: the inspector's scheme switch, the mode switch and the Build button. */
function chromeCorners() {
  /** @param {Element | null | undefined} element */
  const corner = (element) => (element ? Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) : Number.NaN);
  const scheme = document.querySelector("[data-dms-design-scheme]");
  const modes = document.querySelector("[data-dms-mockup-mode-switch]");
  return {
    schemeTrack: corner(scheme),
    schemeSegment: corner(scheme?.querySelector('[aria-checked="true"]')),
    modesTrack: corner(modes),
    modesSegment: corner(modes?.querySelector('[aria-checked="true"]')),
    build: corner(document.querySelector("[data-dms-mockup-build]")),
  };
}

const ROOT_FONT_PX = 16;
const PROJECT_RADII_REM = [0, 0.5];

const SHADCN = `:root {
  --radius: 0.625rem;
  --background: #ffffff;
  --foreground: #0a0a0a;
  --popover: #ffffff;
  --primary: #171717;
  --primary-foreground: #fafafa;
  --secondary: #f5f5f5;
  --muted: #f5f5f5;
  --muted-foreground: #737373;
  --destructive: #e7000b;
  --border: #e5e5e5;
}
.dark {
  --background: #0a0a0a;
  --primary: #e5e5e5;
}
`;

/**
 * The palette `design/theme.json` points the primary role at, or null when there is no file.
 *
 * @param {string} root
 */
function primaryOnDisk(root) {
  const file = join(root, "design", "theme.json");
  return existsSync(file) ? fieldOf(fieldOf(JSON.parse(readFileSync(file, "utf8")), "roles"), "primary") : null;
}

/** The project's design system in `design/`, which the dashboard compiles over the DMS default. */
export const journeys = [
  {
    id: "the-editor-chrome-follows-the-project-radius",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's own controls take the project's corner radius, square at 0 and round at 0.5rem, like the rest of the dashboard",
    entryPoint: "/mockup?name=<mockup>, Design system mode, over a design/ that sets ui.radius",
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
          await tab.goto(`/mockup?name=${name}&page=home`);
          await openDesignMode(tab.page);
          const unit = rem * ROOT_FONT_PX;
          const followed = await tab.page
            .waitForFunction((expected) => Math.abs(Number.parseFloat(getComputedStyle(document.querySelector("[data-dms-design-scheme]") ?? document.body).borderTopLeftRadius) - expected) < 0.05, 2 * unit, { timeout: MODE_TIMEOUT_MS })
            .then(
              () => true,
              () => false,
            );
          const corners = await tab.page.evaluate(chromeCorners);
          await ctx.verify(`at a project radius of ${rem}rem, the editor's controls take it (a corner pinned to the DMS default fails it)`, [
            ctx.holds("the scheme switch's track is twice the unit", followed, JSON.stringify(corners)),
            ctx.equal("the mode switch's track", corners.modesTrack, 2 * unit),
            ctx.equal("the Build button", corners.build, 1.5 * unit),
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
    id: "design-system-mode-edits-a-role-with-undo-and-redo",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Design system mode shows every group of the design system, writes a role's palette to design/, and undo and redo take it back and again",
    entryPoint: "/mockup?name=<mockup>, Design system mode",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "design-mode";
      writeSpec(ctx, name, { title: "Design mode", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=home`);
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
          "the Design system mode draws every group of the design system and the Simple inspector",
          [ctx.equal("board groups", shown.groups.join(), GROUPS.join()), ctx.equal("role cards", shown.roles, 7), ctx.equal("inspector sections", shown.inspector.join(), INSPECTOR.join())],
          { critical: true },
        );

        await tab.page.locator('[data-dms-design-role-row="secondary"] button').first().click();
        await tab.page.locator('[data-dms-design-role-row="secondary"] [data-dms-design-palette="rose"]').click();
        const written = await status(tab.page, "Written");
        await ctx.verify("picking a palette for a role writes it to design/theme.json", [ctx.holds("the status says written", written, "status"), ctx.equal("roles.secondary", secondaryOnDisk(root), "rose")]);

        await tab.page.locator("[data-dms-mockup-undo]:visible").click();
        const undone = await status(tab.page, "Undone");
        await ctx.verify("undo takes the role back", [ctx.holds("the status says undone", undone, "status"), ctx.equal("roles.secondary", secondaryOnDisk(root), undefined)]);

        await tab.page.keyboard.press("Control+Shift+Z");
        const redone = await status(tab.page, "Written");
        await ctx.verify("redo writes it again", [ctx.holds("the status says written", redone, "status"), ctx.equal("roles.secondary", secondaryOnDisk(root), "rose")]);

        await dragSeed(tab.page, ["#3366aa", "#1a70b5", SEED], false);
        const drawn = await tab.page
          .waitForFunction((hex) => getComputedStyle(document.querySelector("[data-dms-design-board]") ?? document.body).getPropertyValue("--ui-color-primary-500").trim() === hex, SEED, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("dragging the seed colour draws it on the board and writes nothing", [ctx.holds("the board draws the dragged colour", drawn, "--ui-color-primary-500"), ctx.equal("design/ while dragging", seedOnDisk(root), { primary: null, hex: null })]);

        await dragSeed(tab.page, [SEED], true);
        const seeded = await status(tab.page, "Written to design/: seed colour");
        await ctx.verify("letting go of the colour the drag already draws writes it to design/", [ctx.holds("the status says the seed colour was written", seeded, "status"), ctx.equal("design/ after the release", seedOnDisk(root), { primary: "seed", hex: SEED })]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
  {
    id: "design-system-mode-imports-a-theme-then-undoes-it",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Design system mode imports a shadcn theme through its mapping screen, writes nothing before Apply, writes it in one history entry, and one undo takes it back",
    entryPoint: "/mockup?name=<mockup>, Design system mode, Start from, Tailwind or shadcn CSS",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "design-import";
      writeSpec(ctx, name, { title: "Design import", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=home`);
        await openDesignMode(tab.page);
        await tab.page.locator("[data-dms-design-starts-open]").click();
        await tab.page.locator('[data-dms-design-start="import-tailwind"]').click();
        await tab.page.locator("[data-dms-design-import-paste]").fill(SHADCN);
        await tab.page.locator("[data-dms-design-import-read]").click();
        await tab.page.waitForSelector('[data-dms-design-import-row="--primary"]', { timeout: MODE_TIMEOUT_MS });
        const mapped = await tab.page.evaluate(() => ({
          rows: document.querySelectorAll("[data-dms-design-import-row]").length,
          confidence: document.querySelectorAll("[data-dms-design-import-confidence]").length,
          after: document.querySelector("[data-dms-design-start-board]")?.getAttribute("data-dms-design-start-board"),
        }));
        await ctx.verify(
          "the mapping screen lists the values with their confidence and draws the after side, with nothing written",
          [ctx.holds("rows", mapped.rows > 5, mapped.rows), ctx.equal("confidence per row", mapped.confidence, mapped.rows), ctx.equal("board", mapped.after, "after"), ctx.equal("design/theme.json", primaryOnDisk(root), null)],
          { critical: true },
        );

        await tab.page.locator("[data-dms-design-start-apply]").click();
        const written = await status(tab.page, "Written");
        await ctx.verify("Apply writes the import to design/ in one entry", [ctx.holds("the status says written", written, "status"), ctx.equal("roles.primary", primaryOnDisk(root), "primary")]);

        await tab.page.locator("[data-dms-mockup-undo]:visible").click();
        const undone = await status(tab.page, "Undone");
        await ctx.verify("one undo takes the whole import back", [ctx.holds("the status says undone", undone, "status"), ctx.equal("roles.primary", primaryOnDisk(root), undefined)]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
];
