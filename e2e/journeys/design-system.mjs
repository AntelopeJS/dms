import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fieldOf } from "../mcp-bridge.mjs";
import { selectOnCanvas } from "./design-system/canvas.mjs";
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
 * @param {string} path
 * @param {string} key
 */
function fieldOnDisk(root, path, key) {
  const file = join(root, "design", path);
  return existsSync(file) ? fieldOf(JSON.parse(readFileSync(file, "utf8")), key) : undefined;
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

/**
 * @param {string} root
 */
function neutralRadiusOnDisk(root) {
  return fieldOf(fieldOf(fieldOf(fieldOnDisk(root, "theme.json", "components"), "button"), "neutral"), "radius") ?? null;
}

/**
 * @param {import("@playwright/test").Page} page
 */
const reachMarks = (page) =>
  page.evaluate(() => {
    /** @type {Record<string, Record<string, number>>} */
    const byCard = {};
    for (const mark of document.querySelectorAll("[data-dms-canvas-mark=reach]")) {
      const card = mark.closest("[data-dms-component-card]")?.getAttribute("data-dms-component-card") ?? "";
      const kind = mark.getAttribute("data-dms-canvas-mark-for") ?? "";
      byCard[card] = { ...byCard[card], [kind]: (byCard[card]?.[kind] ?? 0) + 1 };
    }
    return byCard;
  });

/**
 * @param {import("@playwright/test").Page} page
 */
async function openComponentsMode(page) {
  await page.locator('[data-dms-mockup-mode-switch] [role="radio"]', { hasText: "Components" }).click();
  await page.waitForSelector("[data-dms-component-card]", { timeout: MODE_TIMEOUT_MS });
}

/**
 * Writes a design/ laid out as the builder writes it, whose only token is the radius unit, in both schemes.
 *
 * @param {string} root
 * @param {number} rem
 */
function writeRadius(root, rem) {
  /** @param {string} path @param {unknown} value */
  const write = (path, value) => {
    const file = join(root, "design", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  };
  write("theme.json", { resolver: "tokens/design.resolver.json" });
  write("tokens/design.resolver.json", {
    $schema: "https://www.designtokens.org/schemas/2025.10/resolver.json",
    version: "2025.10",
    sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
    modifiers: { theme: { default: "light", contexts: { light: [{ $ref: "light.tokens.json" }], dark: [{ $ref: "dark.tokens.json" }] } } },
    resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/modifiers/theme" }],
  });
  write("tokens/base.tokens.json", { ui: { radius: { $type: "dimension", $value: { value: rem, unit: "rem" } } } });
  write("tokens/light.tokens.json", {});
  write("tokens/dark.tokens.json", {});
}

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

/**
 * @param {string} root
 */
function cardRadiusOnDisk(root) {
  return fieldOf(fieldOf(fieldOf(fieldOnDisk(root, "theme.json", "components"), "card"), "*"), "radius") ?? null;
}

/** The corner the card sample draws on the Components canvas, in px. */
function cardSampleCorner() {
  const sample = document.querySelector("[data-dms-design-variant='card:default'] [data-dms-workshop-sample] > *");
  return sample ? Number.parseFloat(getComputedStyle(sample).borderTopLeftRadius) : Number.NaN;
}

/** The corner a card draws at the full radius step, `calc(infinity * 1px)`, which the browser clamps to a very large length. */
const FULL_CORNER_PX = 1e6;
const DISK_POLL_MS = 25;

/**
 * Waits until the card sample on the Components canvas draws the full corner, the last step of a drag across the
 * radius slider: an earlier step drawn on the way does not count.
 *
 * @param {import("@playwright/test").Page} page
 */
const drawsFullCorner = (page) =>
  page
    .waitForFunction(
      (least) => {
        const sample = document.querySelector("[data-dms-design-variant='card:default'] [data-dms-workshop-sample] > *");
        return sample !== null && Number.parseFloat(getComputedStyle(sample).borderTopLeftRadius) >= least;
      },
      FULL_CORNER_PX,
      { timeout: MODE_TIMEOUT_MS },
    )
    .then(
      () => true,
      () => false,
    );

/**
 * Waits until `read` answers `expected`, as a file the dev server writes after it answers can lag the answer.
 *
 * @param {() => unknown} read
 * @param {unknown} expected
 */
async function settledOnDisk(read, expected) {
  const deadline = Date.now() + MODE_TIMEOUT_MS;
  while (read() !== expected) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, DISK_POLL_MS));
  }
  return true;
}

/** How the selection of the Components canvas is drawn: on the selected card's surface and on the selected variant's sample, each its own corner and its outline, in px. */
function selectionOutlines() {
  /** @param {Element | null} element */
  const read = (element) => {
    if (!element) return null;
    const style = getComputedStyle(element);
    return {
      corner: Number.parseFloat(style.borderTopLeftRadius),
      outline: style.outlineStyle,
      width: Number.parseFloat(style.outlineWidth),
      offset: Number.parseFloat(style.outlineOffset),
    };
  };
  return {
    card: read(document.querySelector("[data-dms-component-card][data-selected] [data-dms-component-card-body]")),
    sample: read(document.querySelector("[data-dms-design-variant][aria-current] [data-dms-workshop-sample] > *")),
  };
}

/**
 * @param {string} root
 * @param {number} rem
 * @param {string} cardRadius
 */
function writeCardRadius(root, rem, cardRadius) {
  writeRadius(root, rem);
  const theme = { resolver: "tokens/design.resolver.json", components: { card: { "*": { radius: cardRadius } } } };
  writeFileSync(join(root, "design", "theme.json"), `${JSON.stringify(theme, null, 2)}\n`);
}

const ROOT_FONT_PX = 16;
const PROJECT_RADII_REM = [0, 0.5];

/** The project's design system in `design/`, which the dashboard compiles over the DMS default. */
export const journeys = [
  {
    id: "the-editor-chrome-follows-the-project-radius",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's own controls take the project's corner radius, square at 0 and round at 0.5rem, like the rest of the dashboard, each selected segment parallel to its track",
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
            ctx.equal("the scheme switch's selected segment, 3px inside its track", corners.schemeSegment, Math.max(corners.schemeTrack - 3, 0)),
            ctx.equal("the mode switch's selected segment, 3px inside its track", corners.modesSegment, Math.max(corners.modesTrack - 3, 0)),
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
    id: "components-mode-tunes-a-role-with-reach-and-undo",
    frontend: "dev",
    backend: "dev",
    title: "the mockup editor's Components mode previews what \"Apply to\" reaches on the canvas, writes the corner of a role's buttons to design/theme.json, and undo takes it back",
    entryPoint: "/mockup?name=<mockup>, Components mode",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-mode";
      writeSpec(ctx, name, { title: "Components mode", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=home`);
        await openComponentsMode(tab.page);
        const lanes = await tab.page.evaluate(() => [...document.querySelectorAll("[data-dms-components-lane]")].map((lane) => lane.getAttribute("data-dms-components-lane")));
        await ctx.verify("the Components mode draws its lanes", [ctx.equal("lanes", lanes.join(), "atom,molecule,organism,project")], { critical: true });

        await selectOnCanvas(tab.page, "[data-dms-workshop-sample='button:neutral-outline:rest']");
        await tab.page.locator("[data-dms-tuner-rung=role]").hover();
        await tab.page.waitForSelector("[data-dms-canvas-mark=reach]", { timeout: MODE_TIMEOUT_MS });
        const marks = await reachMarks(tab.page);
        await ctx.verify("hovering the role choice tints the neutral rows and halos the neutral buttons of the molecules", [
          ctx.equal("bands in the Buttons card", marks.buttons?.band ?? 0, 1),
          ctx.holds("a halo in the search toolbar", (marks.search_toolbar?.pad ?? 0) > 0, JSON.stringify(marks)),
        ]);

        await tab.page.locator("[data-dms-tuner-rung=role]").click();
        await tab.page.locator("[data-dms-tuner-radius] input[type=range]").evaluate((input) => {
          if (!(input instanceof HTMLInputElement)) throw new Error("no radius control");
          input.value = input.max;
          input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        const written = await tab.page
          .waitForFunction(() => document.querySelector("[data-dms-tuner-radius] [data-dms-tuner-changed]") !== null, undefined, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("the corner of every neutral button is written to design/theme.json", [ctx.holds("the radius control is marked as set", written, "changed mark"), ctx.equal("components.button.neutral.radius", neutralRadiusOnDisk(root), "full")]);

        await tab.page.locator("[data-dms-mockup-undo]:visible").click();
        const undone = await tab.page
          .waitForFunction(() => document.querySelector("[data-dms-tuner-radius] [data-dms-tuner-changed]") === null, undefined, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        await ctx.verify("undo takes the corner back", [ctx.holds("the radius control is no longer set", undone, "changed mark"), ctx.equal("components.button.neutral.radius", neutralRadiusOnDisk(root), null)]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
  {
    id: "components-mode-draws-a-drag-and-writes-it-once",
    frontend: "dev",
    backend: "dev",
    title: "in the mockup editor's Components mode, a drag of the card's corner redraws the card on the canvas while it lasts and writes design/theme.json once, on release",
    entryPoint: "/mockup?name=<mockup>, Components mode, the card variant selected",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-drag";
      writeSpec(ctx, name, { title: "Components drag", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        await tab.goto(`/mockup?name=${name}&page=home`);
        await openComponentsMode(tab.page);
        await selectOnCanvas(tab.page, "[data-dms-design-variant='card:default']");
        const controls = await tab.page.evaluate(() => ["spacing", "text", "radius"].filter((key) => document.querySelector(`[data-dms-tuner-${key}]`) !== null));
        await ctx.verify("the card's shape offers its corner alone, the one setting a card takes", [ctx.equal("controls", controls.join(), "radius")]);

        /** @type {string[]} */
        const writes = [];
        tab.page.on("request", (request) => {
          const url = new URL(request.url());
          if (request.method() === "PATCH" && url.pathname === "/api/mockup-design") writes.push(url.search);
        });
        const before = await tab.page.evaluate(cardSampleCorner);
        const box = await tab.page.locator("[data-dms-tuner-radius]").boundingBox();
        if (!box) throw new Error("no radius control");
        const y = box.y + box.height / 2;
        await tab.page.mouse.move(box.x + 4, y);
        await tab.page.mouse.down();
        for (let step = 1; step <= 20; step += 1) await tab.page.mouse.move(box.x + 4 + ((box.width - 6) * step) / 20, y);
        const drawn = await drawsFullCorner(tab.page);
        const during = await tab.page.evaluate(cardSampleCorner);
        await ctx.verify("the canvas draws the card's corner while the drag lasts, before anything is written (a canvas that waits for design/ fails it)", [
          ctx.holds("the card sample takes the dragged corner", drawn, `${before}px → ${during}px`),
          ctx.equal("writes during the drag", writes.length, 0),
        ]);

        const patched = tab.page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === "/api/mockup-design", { timeout: MODE_TIMEOUT_MS });
        await tab.page.mouse.up();
        const answered = (await patched).ok();
        const onDisk = await settledOnDisk(() => cardRadiusOnDisk(root), "full");
        const written = await tab.page
          .waitForFunction(() => document.querySelector("[data-dms-tuner-radius] [data-dms-tuner-changed]") !== null, undefined, { timeout: MODE_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
        const kept = await drawsFullCorner(tab.page);
        const after = await tab.page.evaluate(cardSampleCorner);
        await ctx.verify("the release writes the corner it ends on, once, and the canvas keeps it", [
          ctx.holds("the write is answered", answered, "PATCH /api/mockup-design"),
          ctx.holds("design/ holds the corner it ends on", onDisk, String(cardRadiusOnDisk(root))),
          ctx.holds("the radius control is marked as set", written, "changed mark"),
          ctx.holds("the card sample keeps the full corner", kept, `${after}px`),
          ctx.equal("writes of the drag", writes.length, 1),
          ctx.equal("the card sample's corner after the write", after, during),
        ]);
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
  {
    id: "components-mode-selection-follows-the-corner",
    frontend: "dev",
    backend: "dev",
    title: "the Components canvas draws its selection around the selected card and variant at a fixed distance from their own corner, square at radius 0 and round at a large one",
    entryPoint: "/mockup?name=<mockup>, Components mode, the card variant selected",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const name = "components-selection";
      writeSpec(ctx, name, { title: "Components selection", pages: [{ id: "home", title: "Home", tree: [{ type: "KpiCard", options: { title: "Revenue" } }] }] });
      try {
        await ctx.verify("the mockup compiles", [ctx.equal("pages", await compiledPages(ctx, name, 1), 1)], { critical: true });
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        for (const [rem, cardRadius] of /** @type {const} */ ([
          [0, "none"],
          [1.5, "full"],
        ])) {
          writeCardRadius(root, rem, cardRadius);
          await tab.goto(`/mockup?name=${name}&page=home`);
          await openComponentsMode(tab.page);
          await selectOnCanvas(tab.page, "[data-dms-design-variant='card:default']");
          await tab.page.waitForSelector("[data-dms-design-variant='card:default'][aria-current]", { timeout: MODE_TIMEOUT_MS });
          const drawn = await tab.page.evaluate(selectionOutlines);
          const outlined = (/** @type {ReturnType<typeof selectionOutlines>["card"]} */ part) => part !== null && part.outline === "solid" && part.width > 0 && part.offset > 0;
          await ctx.verify(`at a project radius of ${rem}rem and a card corner of ${cardRadius}, the selection is the outline of the selected element, which follows its corner outside it (a ring of a fixed corner fails it)`, [
            ctx.holds("the selected card's surface", outlined(drawn.card), JSON.stringify(drawn.card)),
            ctx.holds("the selected variant's sample", outlined(drawn.sample), JSON.stringify(drawn.sample)),
          ]);
        }
      } finally {
        rmSync(join(root, "design"), { recursive: true, force: true });
        rmSync(join(root, "mockups", name), { recursive: true, force: true });
      }
    },
  },
];
