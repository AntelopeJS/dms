import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@antelopejs/dms/e2e").Tab} Tab
 * @typedef {{ name: string, pass: boolean, detail: string }} Check
 * @typedef {{ dark: boolean, samePalette: boolean, fill: string, accent: string }} ButtonsPaint
 * @typedef {{ text: string, primary: string }} BadgesPaint
 * @typedef {{ buttons: ButtonsPaint, badges: BadgesPaint }} Paint
 */

const BUTTONS = "/foundations/foundations-feedback";
const BADGES = "/foundations/foundations-labels";
const BUTTON = "Try it";
const BADGE = "Small";
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
/** The palette the DMS points `secondary` at: once `primary` points at it too, both roles paint the same colors. */
const SECONDARY_PALETTE = "violet";
const REPAINT_TIMEOUT_MS = 15_000;

/**
 * On the page of buttons: whether every primary shade paints as the
 * secondary one, the fill of the primary solid button, and the accent fill the
 * page computes.
 *
 * @param {Tab} tab
 * @returns {Promise<ButtonsPaint>}
 */
async function buttonsPaint(tab) {
  await tab.goto(BUTTONS);
  await tab.page.getByRole("button", { name: BUTTON }).first().waitFor();
  return tab.page.evaluate(
    ([shades, label]) => {
      /** @param {string} value */
      const colorOf = (value) => {
        const probe = document.createElement("span");
        probe.style.color = value;
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      };
      const button = [...document.querySelectorAll("button")].find((node) => node.textContent?.trim() === label);
      return {
        dark: document.documentElement.classList.contains("dark"),
        samePalette: shades.every(
          (shade) => colorOf(`var(--ui-color-primary-${shade})`) === colorOf(`var(--ui-color-secondary-${shade})`),
        ),
        fill: button ? getComputedStyle(button).backgroundColor : "",
        accent: colorOf("var(--dms-accent-fill)"),
      };
    },
    /** @type {const} */ ([SHADES, BUTTON]),
  );
}

/**
 * On the page of badges: the text color of the primary status pill, and the
 * primary text color the page computes.
 *
 * @param {Tab} tab
 * @returns {Promise<BadgesPaint>}
 */
async function badgesPaint(tab) {
  await tab.goto(BADGES);
  const pill = tab.page.getByText(BADGE, { exact: true }).first();
  await pill.waitFor();
  return {
    text: await pill.evaluate((node) => getComputedStyle(node).color),
    primary: await tab.page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--ui-primary)";
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }),
  };
}

/**
 * @param {Ctx} ctx
 * @param {Tab} tab
 * @param {"light" | "dark"} mode
 * @returns {Promise<Paint>}
 */
async function paintIn(ctx, tab, mode) {
  await tab.page.context().addCookies([{ name: "dms-color-mode", value: mode, url: ctx.state.webUrl }]);
  return { buttons: await buttonsPaint(tab), badges: await badgesPaint(tab) };
}

/**
 * @param {string} name
 * @param {boolean} pass
 * @param {unknown} detail
 * @returns {Check}
 */
function check(name, pass, detail) {
  return { name, pass, detail: JSON.stringify(detail) };
}

/**
 * Waits until the open page paints every primary shade as the secondary one.
 *
 * @param {Tab} tab
 * @returns {Promise<boolean>}
 */
function primaryRepainted(tab) {
  return tab.page
    .waitForFunction(
      (shades) => {
        /** @param {string} value */
        const colorOf = (value) => {
          const probe = document.createElement("span");
          probe.style.color = value;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };
        return shades.every(
          (shade) => colorOf(`var(--ui-color-primary-${shade})`) === colorOf(`var(--ui-color-secondary-${shade})`),
        );
      },
      SHADES,
      { timeout: REPAINT_TIMEOUT_MS },
    )
    .then(
      () => true,
      () => false,
    );
}

/** The project's design system in `design/`: its roles reach every component through Nuxt UI's colors. */
export const journeys = [
  {
    id: "a-primary-set-in-design-reaches-buttons-and-badges",
    frontend: "dev",
    title: "a primary palette set in the project's design/ paints the primary buttons and badges, in light and in dark",
    entryPoint: "design/theme.json roles.primary, edited while ajs dms dev serves the dashboard",
    async run(/** @type {Ctx} */ ctx) {
      const root = ctx.state.runPlayground ?? ctx.state.playground;
      const design = join(root, "design");
      rmSync(design, { recursive: true, force: true });
      try {
        const tab = await ctx.tab("admin");
        await tab.signIn("admin");
        const before = { light: await paintIn(ctx, tab, "light"), dark: await paintIn(ctx, tab, "dark") };
        await ctx.verify(
          "without design/, the primary role keeps the DMS palette, not the secondary one",
          [
            check("light: primary and secondary differ", !before.light.buttons.samePalette, before.light.buttons),
            check("dark: primary and secondary differ", !before.dark.buttons.samePalette, before.dark.buttons),
            check("the dark read renders in dark mode", before.dark.buttons.dark, before.dark.buttons),
          ],
          { critical: true },
        );

        mkdirSync(design, { recursive: true });
        writeFileSync(join(design, "theme.json"), `${JSON.stringify({ roles: { primary: SECONDARY_PALETTE } }, null, 2)}\n`);
        await tab.goto(BUTTONS);
        await ctx.verify("the open dashboard takes the primary palette design/ sets", [
          check(`primary paints the ${SECONDARY_PALETTE} palette`, await primaryRepainted(tab), SECONDARY_PALETTE),
        ]);

        for (const mode of /** @type {const} */ (["light", "dark"])) {
          const after = await paintIn(ctx, tab, mode);
          await ctx.verify(`${mode}: buttons and badges follow the primary of design/`, [
            check(`${mode}: every primary shade is the ${SECONDARY_PALETTE} one`, after.buttons.samePalette, after.buttons),
            check(`${mode}: the page renders in ${mode} mode`, after.buttons.dark === (mode === "dark"), after.buttons),
            check(
              `${mode}: the primary button fills with the new accent`,
              after.buttons.fill === after.buttons.accent && after.buttons.fill !== before[mode].buttons.fill,
              { before: before[mode].buttons, after: after.buttons },
            ),
            check(
              `${mode}: the primary pill takes the new primary`,
              after.badges.text === after.badges.primary && after.badges.text !== before[mode].badges.text,
              { before: before[mode].badges, after: after.badges },
            ),
          ]);
        }
      } finally {
        rmSync(design, { recursive: true, force: true });
      }
    },
  },
];
