/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@antelopejs/dms/e2e").Tab} Tab
 */

const SHOWCASE = "/foundations/foundations-surfaces";
const TRACKS = '#segmented [role="radiogroup"]';
/** A theme radius twice the DMS default, as a project's theme may set it. */
const LARGE_RADIUS = "calc(1rem / 1.5)";
/** The clear track, in px, the selected segment keeps from the track's ring on every side. */
const CLEARANCE = 2;

/**
 * How each segmented control on the page draws its selected segment: the clear
 * gap between the segment's ring and the track's ring on the sides where the
 * segment meets the track's edge, and its corner radius against the radius
 * that runs parallel to the track's corner.
 *
 * @param {Tab} tab
 */
function selectedSegments(tab) {
  return tab.page.evaluate((selector) => {
    /** @param {string} shadow @param {boolean} inset */
    const ringWidth = (shadow, inset) =>
      Math.max(
        0,
        ...[...shadow.matchAll(/rgba?\(([^)]*)\) 0px 0px 0px ([\d.]+)px( inset)?/g)]
          .filter((ring) => Boolean(ring[3]) === inset && Number(ring[1].split(",")[3] ?? 1) > 0)
          .map((ring) => Number(ring[2])),
      );
    /** @param {Element} element */
    const drawnRadius = (element) => {
      const box = element.getBoundingClientRect();
      return Math.min(Number.parseFloat(getComputedStyle(element).borderTopLeftRadius), box.height / 2, box.width / 2);
    };
    return [...document.querySelectorAll(selector)].flatMap((track) => {
      const segment = track.querySelector('[role="radio"][aria-checked="true"]');
      if (!segment) return [];
      const outer = track.getBoundingClientRect();
      const inner = segment.getBoundingClientRect();
      const first = segment === track.querySelector('[role="radio"]');
      const last = segment === [...track.querySelectorAll('[role="radio"]')].at(-1);
      const insets = [
        inner.top - outer.top,
        outer.bottom - inner.bottom,
        ...(first ? [inner.left - outer.left] : []),
        ...(last ? [outer.right - inner.right] : []),
      ];
      const inset = Math.min(...insets);
      const rings = ringWidth(getComputedStyle(track).boxShadow, true) + ringWidth(getComputedStyle(segment).boxShadow, false);
      return [
        {
          name: `${track.getAttribute("aria-label")} (${segment.textContent?.trim()})`,
          clearance: Math.round((inset - rings) * 100) / 100,
          radius: Math.round(drawnRadius(segment) * 100) / 100,
          parallelRadius: Math.round(Math.max(drawnRadius(track) - inset, 0) * 100) / 100,
        },
      ];
    });
  }, TRACKS);
}

/**
 * @param {Ctx} ctx
 * @param {Tab} tab
 * @param {string} theme
 */
async function verifySegments(ctx, tab, theme) {
  const segments = await selectedSegments(tab);
  await ctx.verify(`at the ${theme}, every selected segment sits inside its track, clear of its edge and with parallel corners`, [
    ctx.holds("the showcase draws segmented controls", segments.length >= 5, `${segments.length} controls`),
    ...segments.flatMap((segment) => [
      ctx.holds(`${segment.name} keeps ${CLEARANCE}px clear of the track's edge`, segment.clearance >= CLEARANCE, `${segment.clearance}px`),
      ctx.holds(
        `${segment.name} rounds its corners parallel to the track's`,
        Math.abs(segment.radius - segment.parallelRadius) < 0.5,
        `radius ${segment.radius}px, parallel ${segment.parallelRadius}px`,
      ),
    ]),
  ]);
}

/**
 * The widths each segmented control on the page takes as each of its enabled
 * segments is picked in turn, in px.
 *
 * @param {Tab} tab
 */
async function widthsBySelection(tab) {
  const controls = [];
  for (const track of await tab.page.locator(TRACKS).all()) {
    const widths = [];
    for (const segment of await track.locator('[role="radio"]:enabled').all()) {
      await segment.click();
      widths.push(await track.evaluate((element) => element.getBoundingClientRect().width));
    }
    if (widths.length) controls.push({ name: await track.getAttribute("aria-label"), widths });
  }
  return controls;
}

/** DmsSegmentedControl's selected segment and width, in every size and layout. */
export const journeys = [
  {
    id: "segmented-selected-segment-inset",
    title: "a segmented control's selected segment sits inset in its track, clear of the edge with parallel corners, at any theme radius",
    entryPoint: SHOWCASE,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await ctx.tab("admin");
      await tab.signIn("admin");
      await tab.goto(SHOWCASE);
      await tab.page.locator(TRACKS).first().waitFor();
      await verifySegments(ctx, tab, "default radius");
      await tab.page.evaluate((radius) => document.documentElement.style.setProperty("--ui-radius", radius), LARGE_RADIUS);
      await verifySegments(ctx, tab, "larger theme radius");
    },
  },
  {
    id: "segmented-width-by-selection",
    title: "a segmented control keeps one width whichever segment is selected, in every size",
    entryPoint: SHOWCASE,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await ctx.tab("admin");
      await tab.signIn("admin");
      await tab.goto(SHOWCASE);
      await tab.page.locator(TRACKS).first().waitFor();
      const controls = await widthsBySelection(tab);
      await ctx.verify("no segmented control of the showcase changes width with its selection", [
        ctx.holds("the showcase draws segmented controls", controls.length >= 5, `${controls.length} controls`),
        ...controls.map(({ name, widths }) =>
          ctx.holds(`${name} keeps one width`, new Set(widths).size === 1, `${widths.join(", ")}px`),
        ),
      ]);
    },
  },
];
