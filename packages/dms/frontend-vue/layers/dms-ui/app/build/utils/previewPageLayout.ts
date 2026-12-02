import {
  isBoolean,
  isNumber,
  isObject,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import type { PreviewSketch } from "./blockPreview";
import { isPreviewSketch } from "./blockPreviewNavigation";
import type { MockupSpecPage } from "./mockupSpec";

/**
 * The layouts a mockup page is drawn in, named after their factories:
 * `DefaultLayout`, `FormPageLayout`, `SettingsLayout` and `EmptyLayout`.
 */
export const PREVIEW_PAGE_LAYOUTS = [
  "default",
  "form-page",
  "settings",
  "empty",
] as const;
export type PreviewPageLayoutType = (typeof PREVIEW_PAGE_LAYOUTS)[number];

/** The options of a layout, each one the layout's factory takes. */
export interface PreviewPageLayoutOptions {
  fullWidth?: boolean;
  hideHeader?: boolean;
  fillHeight?: boolean;
  hideBrand?: boolean;
  hideFooter?: boolean;
}

const LAYOUT_TYPES: ReadonlySet<unknown> = new Set(PREVIEW_PAGE_LAYOUTS);

const LAYOUT_OPTION_KEYS: readonly string[] = [
  "fullWidth",
  "hideHeader",
  "fillHeight",
  "hideBrand",
  "hideFooter",
] satisfies (keyof PreviewPageLayoutOptions)[];

/** One of the DMS's layouts a page is drawn in, with its options. */
export interface PreviewBuiltInLayout {
  type: PreviewPageLayoutType;
  options?: PreviewPageLayoutOptions;
}

/** The side of the page a custom layout's aside is on. */
export type PreviewAsideSide = "start" | "end";

const ASIDE_SIDES: ReadonlySet<unknown> = new Set<PreviewAsideSide>([
  "start",
  "end",
]);

/** The aside of a custom layout: a sketch beside the page, `width` pixels wide. */
export interface PreviewLayoutAside extends PreviewSketch {
  width: number;
  side: PreviewAsideSide;
}

/**
 * A layout the spec declares, resolved for the page that names it: sketches
 * drawn above, beside and under the page, and whether the dashboard's
 * sidebar, top bar and page header stay around it.
 */
export interface PreviewCustomLayout {
  type: "custom";
  id: string;
  title: string;
  dashboard: boolean;
  header?: PreviewSketch;
  aside?: PreviewLayoutAside;
  footer?: PreviewSketch;
}

/** The layout a page is drawn in: one of the DMS's with its options, or a custom layout of the mockup. */
export type PreviewPageLayout = PreviewBuiltInLayout | PreviewCustomLayout;

/** The sketches a custom layout draws around the page. */
export interface PreviewCustomRegions {
  header?: PreviewSketch;
  aside?: PreviewLayoutAside;
  footer?: PreviewSketch;
}

/** What the preview draws around a page's blocks. */
export interface PreviewFrame {
  /** The dashboard's sidebar and top bar. */
  dashboard: boolean;
  /** The page header: title, icon, description and buttons. */
  header: boolean;
  /** The blocks span the panel, else a readable column. */
  fullWidth: boolean;
  /** The settings navigation beside the page. */
  settings: boolean;
  /** The page fills the frame's height, its last block taking what is left. */
  fillHeight: boolean;
  /** Without the dashboard: the app logo and the theme toggle above the page. */
  brand: boolean;
  /** Without the dashboard: the footer under the page. */
  footer: boolean;
  /** A custom layout's sketches around the page; absent for the DMS's own layouts. */
  custom?: PreviewCustomRegions;
}

function isRecord(
  value: Parameters<typeof isObject>[0],
): value is Record<string, unknown> {
  return isObject(value) && value !== null && !Array.isArray(value);
}

function isLayoutType(value: unknown): value is PreviewPageLayoutType {
  return LAYOUT_TYPES.has(value);
}

function isOptionalBoolean(value: Parameters<typeof isBoolean>[0]): boolean {
  return value === undefined || isBoolean(value);
}

function isLayoutOptions(value: unknown): value is PreviewPageLayoutOptions {
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => LAYOUT_OPTION_KEYS.includes(key)) &&
    isOptionalBoolean(value.fullWidth) &&
    isOptionalBoolean(value.hideHeader) &&
    isOptionalBoolean(value.fillHeight) &&
    isOptionalBoolean(value.hideBrand) &&
    isOptionalBoolean(value.hideFooter)
  );
}

function isOptionalSketch(value: unknown): value is PreviewSketch | undefined {
  return value === undefined || isPreviewSketch(value);
}

function isLayoutAside(value: unknown): value is PreviewLayoutAside {
  return (
    isPreviewSketch(value) &&
    isRecord(value) &&
    isNumber(value.width) &&
    Number.isFinite(value.width) &&
    ASIDE_SIDES.has(value.side)
  );
}

function isCustomLayout(value: unknown): value is PreviewCustomLayout {
  return (
    isRecord(value) &&
    value.type === "custom" &&
    isString(value.id) &&
    isString(value.title) &&
    isBoolean(value.dashboard) &&
    isOptionalSketch(value.header) &&
    (value.aside === undefined || isLayoutAside(value.aside)) &&
    isOptionalSketch(value.footer)
  );
}

function isBuiltInLayout(value: unknown): value is PreviewBuiltInLayout {
  return (
    isRecord(value) &&
    isLayoutType(value.type) &&
    (value.options === undefined || isLayoutOptions(value.options))
  );
}

/**
 * Whether `value` is a layout a page is drawn in: one of the DMS's, each
 * option a boolean the layouts take, or a custom layout, each region a sketch.
 */
export function isPreviewPageLayout(
  value: unknown,
): value is PreviewPageLayout {
  return isBuiltInLayout(value) || isCustomLayout(value);
}

/** A page's `layout`: as `spec.json` writes it (a layout's name, or `{ type, options }`), or as the viewer's state holds it. */
export type PageLayoutField = PreviewPageLayout | MockupSpecPage[string];

/** The layout `layout` names: `default` when the page names none, nothing when it names no layout the pages take. */
export function pageLayoutType(
  layout: PageLayoutField | undefined,
): PreviewPageLayoutType | undefined {
  if (layout === undefined) return "default";
  const name =
    isObject(layout) && layout !== null && !Array.isArray(layout)
      ? layout.type
      : layout;
  return PREVIEW_PAGE_LAYOUTS.find((type) => type === name);
}

/** Whether `value` is absent, or a layout a page is drawn in. */
export function isOptionalPreviewPageLayout(
  value: unknown,
): value is PreviewPageLayout | undefined {
  return value === undefined || isPreviewPageLayout(value);
}

/** Whether `value` is absent, or an object of strings, as a render's `params` and `query` are. */
export function isOptionalStringRecord(
  value: Parameters<typeof isObject>[0],
): boolean {
  return (
    value === undefined ||
    (isObject(value) &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value).every(isString))
  );
}

/**
 * What the preview draws around a page in `layout`, as the layout draws a
 * real page: the dashboard frame of `DefaultLayout()` when there is none.
 */
export function previewFrameOf(
  layout: PreviewPageLayout | undefined,
): PreviewFrame {
  if (layout?.type === "custom") return customFrameOf(layout);
  const options = layout?.options ?? {};
  const fillHeight = options.fillHeight ?? false;
  if (layout?.type === "empty") {
    return {
      dashboard: false,
      header: false,
      fullWidth: true,
      settings: false,
      fillHeight,
      brand: !(options.hideBrand ?? false),
      footer: !(options.hideFooter ?? false),
    };
  }
  const type = layout?.type ?? "default";
  return {
    dashboard: true,
    header: !(options.hideHeader ?? false),
    fullWidth: type === "default" && (options.fullWidth ?? true),
    settings: type === "settings",
    fillHeight,
    brand: false,
    footer: false,
  };
}

/**
 * What the preview draws around a page in a custom layout: the dashboard's
 * sidebar, top bar and page header when the layout keeps the dashboard, none
 * of them and no logo or footer when it does not, and the layout's sketches,
 * the blocks spanning the panel either way.
 */
function customFrameOf(layout: PreviewCustomLayout): PreviewFrame {
  return {
    dashboard: layout.dashboard,
    header: layout.dashboard,
    fullWidth: true,
    settings: false,
    fillHeight: false,
    brand: false,
    footer: false,
    custom: {
      ...(layout.header && { header: layout.header }),
      ...(layout.aside && { aside: layout.aside }),
      ...(layout.footer && { footer: layout.footer }),
    },
  };
}
