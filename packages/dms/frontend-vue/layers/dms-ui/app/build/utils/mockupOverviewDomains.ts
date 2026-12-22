import type { PreviewRect } from "./blockPreviewMessages";
import type { MockupPageState } from "./mockup";
import {
  framesBounds,
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
  splitEvenly,
  type OverviewFrame,
  type OverviewLayout,
  type OverviewPage,
} from "./mockupOverview";
import { isAppPage, moduleOfPage } from "./mockupModuleNavigation";
import { hasWritingForm, type PageExits } from "./mockupPageExits";
import { pageForest } from "./mockupPageTree";

/** The space between two columns, which holds the edges of two zones and the arrows that pass between them. */
const DOMAIN_COLUMN_GAP = 480;

/** The space between two pages of a column, which holds the arrows between the objects and their labels. */
const DOMAIN_ROW_GAP = 800;

/** The space between a zone's edge and its frames, but over them. */
const ZONE_PADDING = 160;

/** The space between a zone's top edge and its frames, which holds its label over its pages' titles. */
const ZONE_HEADER = 640;

/** The space between the zones of two shelves, which the arrows between them run along. */
const SHELF_GAP = 560;

/** The width over height of the screen the zones are laid out for. */
const SCREEN_RATIO = 1.6;

/** The height a page counts for before it is measured, so that the zones stay where they are once it is. */
const USUAL_PAGE_HEIGHT = 1100;

const COLUMN_PITCH = OVERVIEW_FRAME_WIDTH + DOMAIN_COLUMN_GAP;

/** How each page leads to the others, by its id. */
export type MockupExits = ReadonlyMap<string, PageExits>;

/** Where the menu puts a page, but its section: the app's own menu, a module's or the Settings. */
function menuOf(page: MockupPageState): string {
  return isAppPage(page) ? "app" : (moduleOfPage(page) ?? "settings");
}

/**
 * The page a page the menu leaves out belongs under when the spec names no
 * parent: a page of the same menu that links to it, first one whose rows open
 * it, then one of its section, then one the menu shows.
 */
function openerOf(
  page: MockupPageState,
  pages: readonly MockupPageState[],
  exits: MockupExits,
): string | undefined {
  if (page.menu !== false) return undefined;
  const weightOf = (opener: MockupPageState) =>
    (exits.get(opener.id)?.rows.has(page.id) ? 4 : 0) +
    (page.category !== undefined && opener.category === page.category ? 2 : 0) +
    (opener.menu === false ? 0 : 1);
  return pages
    .filter(
      (opener) =>
        opener.id !== page.id &&
        menuOf(opener) === menuOf(page) &&
        opener.links?.includes(page.id),
    )
    .sort((a, b) => weightOf(b) - weightOf(a))[0]?.id;
}

/**
 * The objects of the mockup, such as Leads or Quotes, each as its pages: the
 * page the menu shows, its list, first, then the pages that show one record,
 * then the forms. An object is a page and every page under it, by the parents
 * the spec names, and for a page the menu leaves out without one, by the
 * links that open it. A page no other opens is an object of its own.
 */
export function mockupObjects(
  pages: readonly MockupPageState[],
  exits: MockupExits,
): MockupPageState[][] {
  const ids = new Set(pages.map((page) => page.id));
  const parents = new Map(
    pages.map((page) => [
      page.id,
      page.parent !== undefined && ids.has(page.parent)
        ? page.parent
        : openerOf(page, pages, exits),
    ]),
  );
  const forest = pageForest(pages, {
    idOf: (page) => page.id,
    parentOf: (page) => parents.get(page.id),
  });
  const opened = (kind: "rows" | "forms") =>
    new Set([...exits.values()].flatMap((entry) => [...entry[kind]]));
  const forms = opened("forms");
  const records = opened("rows");
  const isForm = (page: MockupPageState): boolean => {
    if (forms.has(page.id)) return true;
    if (records.has(page.id)) return false;
    return hasWritingForm(page.tree) || (!page.route && page.menu === false);
  };
  return forest.roots.map((root) => {
    const under = forest.descendants(root.id).map(({ page }) => page);
    return [
      root,
      ...under.filter((page) => !isForm(page)),
      ...under.filter(isForm),
    ];
  });
}

/** A section of the sidebar and the objects in it, each a column of pages from the top down. */
export interface OverviewDomain<Label> {
  label: Label;
  objects: readonly (readonly OverviewPage[])[];
}

/** A row of columns that belong to one zone, on a shelf. */
interface ZoneRow {
  /** The zone's index. */
  zone: number;
  columns: readonly (readonly OverviewPage[])[];
}

/** The zones in their order on shelves of at most `width` columns. A zone with more takes as many shelves of its own. */
function shelvesOf(
  zones: readonly OverviewDomain<unknown>[],
  width: number,
): ZoneRow[][] {
  const shelves: ZoneRow[][] = [];
  let room = 0;
  for (const [zone, { objects }] of zones.entries()) {
    if (objects.length <= room) {
      shelves.at(-1)?.push({ zone, columns: objects });
      room -= objects.length;
    } else {
      for (const columns of splitEvenly(objects, width))
        shelves.push([{ zone, columns }]);
      room = Math.max(0, width - objects.length);
    }
  }
  return shelves;
}

/** The shelves the zones show largest on, all in view at once. */
function fittingShelves(
  zones: readonly OverviewDomain<unknown>[],
): ZoneRow[][] {
  const sizeOf = (shelves: readonly ZoneRow[][]) => {
    const columns = shelves.map((shelf) => shelf.flatMap((row) => row.columns));
    const width =
      Math.max(...columns.map((shelf) => shelf.length)) * COLUMN_PITCH;
    const height = columns
      .map((shelf) => Math.max(...shelf.map((stack) => stack.length)))
      .reduce(
        (sum, rows) =>
          sum + rows * (USUAL_PAGE_HEIGHT + DOMAIN_ROW_GAP) + ZONE_HEADER,
        0,
      );
    return Math.max(width / SCREEN_RATIO, height);
  };
  const [first = [], ...others] = Array.from(
    { length: zones.reduce((sum, zone) => sum + zone.objects.length, 0) },
    (_, index) => shelvesOf(zones, index + 1),
  );
  return others.reduce(
    (best, shelves) => (sizeOf(shelves) < sizeOf(best) ? shelves : best),
    first,
  );
}

/** The columns of a shelf side by side from the left edge, their first pages in one row, their second ones in the next. */
function layoutShelf(shelf: readonly ZoneRow[], top: number) {
  const columns = shelf.flatMap((row) => row.columns);
  const rows = Math.max(...columns.map((pages) => pages.length));
  const frames: OverviewFrame[] = [];
  let y = top;
  let bottom = top;
  for (let row = 0; row < rows; row++) {
    for (const [column, pages] of columns.entries()) {
      const page = pages[row];
      if (!page) continue;
      const height = Math.max(page.height ?? 0, OVERVIEW_MIN_HEIGHT);
      const x = column * COLUMN_PITCH;
      frames.push({
        id: page.id,
        rect: { x, y, width: OVERVIEW_FRAME_WIDTH, height },
      });
      bottom = Math.max(bottom, y + height);
    }
    y = bottom + DOMAIN_ROW_GAP;
  }
  return { frames, bottom };
}

function zoneAround({ x, y, width, height }: PreviewRect): PreviewRect {
  return {
    x: x - ZONE_PADDING,
    y: y - ZONE_HEADER,
    width: width + ZONE_PADDING * 2,
    height: height + ZONE_HEADER + ZONE_PADDING,
  };
}

/**
 * Lays each section out as a zone: each of its objects in a column, the
 * object's pages one under the other, in rows the zones side by side share.
 * The zones wrap, so that all of them show as large as they can on a screen.
 * A section without pages takes no room. The frames come back zone by zone,
 * each object's together.
 */
export function layoutDomains<Label>(
  domains: readonly OverviewDomain<Label>[],
): OverviewLayout<Label> {
  const zones = domains.filter((domain) => domain.objects.length > 0);
  if (!zones.length) return { frames: [], labels: [] };
  const laid = new Map<string, OverviewFrame>();
  let top = 0;
  const shelves = fittingShelves(zones);
  for (const [index, shelf] of shelves.entries()) {
    const { frames, bottom } = layoutShelf(shelf, top);
    for (const frame of frames) laid.set(frame.id, frame);
    const isZoneOver = shelves[index + 1]?.[0]?.zone !== shelf[0]?.zone;
    top =
      bottom +
      (isZoneOver ? ZONE_PADDING + SHELF_GAP + ZONE_HEADER : DOMAIN_ROW_GAP);
  }
  const framesOf = zones.map(({ objects }) =>
    objects
      .flat()
      .map(({ id }) => laid.get(id))
      .filter((frame) => frame !== undefined),
  );
  return {
    frames: framesOf.flat(),
    labels: zones.flatMap(({ label }, zone) => {
      const frames = framesOf[zone] ?? [];
      const bounds = framesBounds(frames);
      return bounds
        ? [
            {
              label,
              x: bounds.x,
              y: bounds.y,
              width: bounds.width,
              pages: frames.map((frame) => frame.id),
              zone: zoneAround(bounds),
            },
          ]
        : [];
    }),
  };
}
