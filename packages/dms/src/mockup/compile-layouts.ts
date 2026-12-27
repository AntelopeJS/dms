import { isCustomLayoutRef } from "./layouts";
import type {
  MockupCustomLayout,
  MockupCustomLayoutState,
  MockupLayoutAsideState,
  MockupLayoutRegionState,
  MockupPageLayout,
  MockupPageLayoutState,
} from "./model";
import {
  LAYOUT_ASIDE_DEFAULT_SIDE,
  LAYOUT_ASIDE_DEFAULT_WIDTH,
  LAYOUT_REGION_DEFAULT_HEIGHTS,
} from "./model";
import type { SketchScope } from "./sketch";
import { drawSketch } from "./sketch-draw";

/** The custom layouts of a spec as the viewer draws them, by id. */
export type CustomLayouts = ReadonlyMap<string, MockupCustomLayoutState>;

function regionState(
  region: { html: string; css?: string; height?: number },
  at: keyof typeof LAYOUT_REGION_DEFAULT_HEIGHTS,
  pointer: string,
  scope: SketchScope,
): MockupLayoutRegionState {
  const drawn = drawSketch(region, pointer, "layout region", scope);
  const state: MockupLayoutRegionState = {
    html: drawn.html,
    height: region.height ?? LAYOUT_REGION_DEFAULT_HEIGHTS[at],
  };
  if (drawn.css !== undefined) state.css = drawn.css;
  return state;
}

function compileLayout(
  layout: MockupCustomLayout,
  pointer: string,
  scope: SketchScope,
): MockupCustomLayoutState {
  const state: MockupCustomLayoutState = {
    type: "custom",
    id: layout.id,
    title: layout.title,
    dashboard: layout.dashboard ?? true,
  };
  if (layout.header) {
    state.header = regionState(
      layout.header,
      "header",
      `${pointer}/header`,
      scope,
    );
  }
  if (layout.aside) {
    const aside: MockupLayoutAsideState = {
      ...regionState(layout.aside, "aside", `${pointer}/aside`, scope),
      width: layout.aside.width ?? LAYOUT_ASIDE_DEFAULT_WIDTH,
      side: layout.aside.side ?? LAYOUT_ASIDE_DEFAULT_SIDE,
    };
    state.aside = aside;
  }
  if (layout.footer) {
    state.footer = regionState(
      layout.footer,
      "footer",
      `${pointer}/footer`,
      scope,
    );
  }
  return state;
}

/**
 * The spec's custom layouts as the viewer draws them, by id, with their
 * issues in `scope`. The first layout of an id stands for it.
 */
export function compileLayouts(
  layouts: readonly MockupCustomLayout[],
  scope: SketchScope,
): CustomLayouts {
  const compiled = new Map<string, MockupCustomLayoutState>();
  layouts.forEach((layout, index) => {
    const state = compileLayout(layout, `/layouts/${index}`, scope);
    if (!compiled.has(layout.id)) compiled.set(layout.id, state);
  });
  return compiled;
}

/** `SettingsLayout()`, which every page under `settingsCategory` takes unless it writes a layout of its own. */
export const SETTINGS_LAYOUT_STATE: MockupPageLayoutState = {
  type: "settings",
};

/**
 * The layout the viewer draws `page` in: the custom layout it names, resolved,
 * else the layout it writes. A settings page that writes none takes
 * `SettingsLayout()`, as a page under `settingsCategory` does; one that
 * writes a layout keeps it, as a real page that opts out of it does.
 */
export function layoutStateOf(
  layout: MockupPageLayout | undefined,
  inSettings: boolean,
  layouts: CustomLayouts,
): MockupPageLayoutState | undefined {
  if (layout === undefined)
    return inSettings ? SETTINGS_LAYOUT_STATE : undefined;
  if (!isCustomLayoutRef(layout)) return layout;
  return layouts.get(layout.id);
}
