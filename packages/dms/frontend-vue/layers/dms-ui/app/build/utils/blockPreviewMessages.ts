import type { JsonValue } from "../../../../dms-core/app/types/json";
import {
  isBoolean,
  isNumber,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import { isObjectValue } from "./json";
import { isPreviewHeader, type PreviewHeader } from "./previewHeader";
import { parseBlockRects, parseFont, parseRect } from "./blockPreviewRects";
import {
  isPreviewTheme,
  isPreviewTree,
  type PreviewSketch,
  type PreviewTheme,
  type PreviewTree,
} from "./blockPreview";
import type { MockupSectionEdit } from "./mockupSections";
import {
  isOptionalPreviewPageLayout,
  isOptionalStringRecord,
  type PreviewPageLayout,
} from "./previewPageLayout";
import { parseSectionEdit } from "./mockupSectionEdits";
import { isRecord, PREVIEW_CHANNEL } from "./blockPreviewChannel";
import {
  isCaptureRequestMessage,
  parseCaptureAnswer,
  type PreviewCaptureAnswer,
  type PreviewCaptureRequestMessage,
} from "./blockPreviewCapture";
import {
  isVariablesMessage,
  type PreviewVariablesMessage,
} from "./blockPreviewVariables";

export * from "./blockPreviewChannel";
export * from "./blockPreviewCapture";
export * from "./blockPreviewVariables";

/** One entry of the sidebar the preview draws around the blocks. */
export interface PreviewNavigationItem {
  id: string;
  label: string;
  icon?: string;
}

/** A category of the sidebar: the header its entries are listed under. */
export interface PreviewNavigationCategory {
  id: string;
  title: string;
  icon?: string;
}

/** A section of the sidebar: a category and its entries, or the default section's entries. */
export interface PreviewNavigationSection {
  /** None for the default section, which holds the pages without a category. */
  category?: PreviewNavigationCategory;
  items: PreviewNavigationItem[];
}

/** The sidebar the preview draws around the blocks, as a dashboard does. */
export interface PreviewNavigation {
  title?: string;
  /** The default section first, then each category in the menu's order. */
  sections: PreviewNavigationSection[];
  /** The id of the entry drawn as the current one. */
  active?: string;
  /** The sidebar edits its sections, each change posted as a `section-edit`. */
  editable?: boolean;
  /** Sketches drawn below the sidebar's own widgets. */
  widgets?: PreviewSidebarWidget[];
}

/** A sketch the sidebar draws among its widgets, `caption` over it. */
export interface PreviewSidebarWidget extends PreviewSketch {
  id: string;
}

/** A box in the preview's document, in CSS pixels from its top-left corner. */
export interface PreviewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How a text is drawn, so an input laid over it reads the same. */
export interface PreviewFont {
  family: string;
  size: string;
  weight: string;
  lineHeight: string;
  letterSpacing: string;
  color: string;
  align: string;
}

/** Parent → iframe: draw this tree. */
export interface PreviewRenderMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "render";
  tree: PreviewTree;
  theme?: PreviewTheme;
  locale?: string;
  /** Paints no background; kept from the previous state when absent. */
  transparent?: boolean;
  /** Pads the blocks off the frame's edges; kept from the previous state when absent. */
  padding?: boolean;
  /** Draws the blocks inside this sidebar; none when absent. */
  navigation?: PreviewNavigation;
  /** Draws this page header, and the dashboard's top bar over it, above the blocks; none when absent. */
  header?: PreviewHeader;
  /** Draws the page in this layout, which may leave out the sidebar, the top bar and the header; the dashboard frame when absent. */
  pageLayout?: PreviewPageLayout;
  /** The route parameters the blocks fill `{{params.X}}` with, as a page's route gives them; none when absent. */
  params?: Record<string, string>;
  /** The query parameters of the page the blocks are on, as its URL gives them; none when absent. */
  query?: Record<string, string>;
  /** Names this render: each `layout` the preview posts names the last render it laid out, so a parent can tell a layout of an earlier render from the one it waits for. */
  renderId?: number;
}

/** Parent → iframe: switch the color mode. */
export interface PreviewThemeMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "theme";
  theme: PreviewTheme;
}

/**
 * Parent → iframe: while enabled, hovering a block outlines it and a click
 * selects it instead of reaching it.
 */
export interface PreviewInspectMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "inspect";
  enabled: boolean;
}

/**
 * Parent → iframe: the frame is at least this tall, in CSS pixels, so a short
 * page fills the window it is drawn in: the sidebar and the background reach
 * the bottom. A longer page grows past it; 0 lifts the floor.
 */
export interface PreviewMinHeightMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "min-height";
  height: number;
}

/**
 * Parent → iframe: the parent listens now. A mounted preview says `ready`
 * again, because a parent can start listening after the preview said it:
 * the frame of a page rendered on the server loads before the page hydrates.
 */
export interface PreviewHelloMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "hello";
}

export type PreviewInboundMessage =
  | PreviewRenderMessage
  | PreviewThemeMessage
  | PreviewInspectMessage
  | PreviewMinHeightMessage
  | PreviewCaptureRequestMessage
  | PreviewHelloMessage
  | PreviewVariablesMessage;

/** Iframe → parent: mounted, ready for `render`. */
export interface PreviewReadyMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "ready";
}

/** Iframe → parent: the content is now this tall, in CSS pixels. */
export interface PreviewResizeMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "resize";
  height: number;
}

/** Iframe → parent: something could not be drawn. */
export interface PreviewErrorMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "error";
  message: string;
}

/** Iframe → parent: the block at this layout path was clicked while inspecting. */
export interface PreviewSelectMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "select";
  /** Layout path of the block: its root key `block-<i>`, then each child id, joined by dots. */
  path: string;
  /** The innermost atom of the Components canvas the click landed on in that block. */
  atom?: PreviewAtom;
}

/** An atom of the Components canvas, as the preview names a marked element. */
export interface PreviewAtom {
  atom: string;
  variant: string;
}

/** Where one block of the preview sits. */
export interface PreviewBlockRect {
  /** Layout path of the block, as `select` names it. */
  path: string;
  rect: PreviewRect;
}

/**
 * Iframe → parent, while inspecting: where each block sits, after each render
 * and each change of size. The iframe is sized to its content, so the parent
 * lays its own drawing over these boxes as they are.
 */
export interface PreviewLayoutMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "layout";
  blocks: PreviewBlockRect[];
  /** The `renderId` of the last render the preview received when it measured these blocks; absent when that render named none. */
  renderId?: number;
}

/** Iframe → parent, while inspecting: a text of a block was double-clicked. */
export interface PreviewTextMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "text";
  path: string;
  text: string;
  rect: PreviewRect;
  font: PreviewFont;
}

/** Iframe → parent, while inspecting: the page header was clicked, which picks the page itself. */
export interface PreviewSelectPageMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "select-page";
}

/** Iframe → parent: an entry of the sidebar, or a link to a page of the mockup, was clicked. */
export interface PreviewNavigateMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "navigate";
  id: string;
  /** The row the page shows, which a link from a row passes. */
  record?: string;
}

/** Iframe → parent: Escape was pressed in the page, and no menu or dialog of its own took it. */
export interface PreviewEscapeMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "escape";
}

/** Iframe → parent: the sidebar changed its sections, which the parent writes to the spec. */
export interface PreviewSectionEditMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "section-edit";
  edit: MockupSectionEdit;
}

/**
 * Iframe → parent: the pointer was pressed in the preview, with this button.
 * The parent's own document never sees a press in the iframe, and inspecting
 * keeps the press from moving the focus there.
 */
export interface PreviewPressMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "press";
  button: number;
}

export type PreviewOutboundMessage =
  | PreviewReadyMessage
  | PreviewResizeMessage
  | PreviewErrorMessage
  | PreviewSelectMessage
  | PreviewLayoutMessage
  | PreviewTextMessage
  | PreviewSelectPageMessage
  | PreviewNavigateMessage
  | PreviewEscapeMessage
  | PreviewSectionEditMessage
  | PreviewPressMessage
  | PreviewCaptureAnswer;

function isOptionalString(value: Parameters<typeof isString>[0]): boolean {
  return value === undefined || isString(value);
}

function isNavigationItem(value: unknown): value is PreviewNavigationItem {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.label) &&
    isOptionalString(value.icon)
  );
}

function isSidebarWidget(value: unknown): value is PreviewSidebarWidget {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.html) &&
    isOptionalString(value.css) &&
    isOptionalString(value.caption) &&
    isNumber(value.height) &&
    Number.isFinite(value.height)
  );
}

function isNavigationCategory(
  value: unknown,
): value is PreviewNavigationCategory {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon)
  );
}

function isNavigationSection(
  value: unknown,
): value is PreviewNavigationSection {
  return (
    isRecord(value) &&
    (value.category === undefined || isNavigationCategory(value.category)) &&
    Array.isArray(value.items) &&
    value.items.every(isNavigationItem)
  );
}

/** Whether `value` is a sidebar a `render` may carry, every entry checked. */
export function isPreviewNavigation(
  value: unknown,
): value is PreviewNavigation {
  return (
    isRecord(value) &&
    isOptionalString(value.title) &&
    isOptionalString(value.active) &&
    (value.editable === undefined || isBoolean(value.editable)) &&
    Array.isArray(value.sections) &&
    value.sections.every(isNavigationSection) &&
    (value.widgets === undefined ||
      (Array.isArray(value.widgets) && value.widgets.every(isSidebarWidget)))
  );
}

function isRenderMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewRenderMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "render" &&
    isPreviewTree(value.tree) &&
    (value.theme === undefined || isPreviewTheme(value.theme)) &&
    (value.locale === undefined || isString(value.locale)) &&
    (value.transparent === undefined || isBoolean(value.transparent)) &&
    (value.padding === undefined || isBoolean(value.padding)) &&
    (value.navigation === undefined || isPreviewNavigation(value.navigation)) &&
    (value.header === undefined || isPreviewHeader(value.header)) &&
    isOptionalPreviewPageLayout(value.pageLayout) &&
    [value.params, value.query].every(isOptionalStringRecord) &&
    (value.renderId === undefined || isNumber(value.renderId))
  );
}

function isThemeMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewThemeMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "theme" &&
    isPreviewTheme(value.theme)
  );
}

function isInspectMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewInspectMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "inspect" &&
    isBoolean(value.enabled)
  );
}

function isHelloMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewHelloMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "hello"
  );
}

function isMinHeightMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewMinHeightMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "min-height" &&
    isNumber(value.height) &&
    Number.isFinite(value.height) &&
    value.height >= 0
  );
}

/**
 * The preview message `data` is, or undefined for anything else posted to the
 * window (another channel, a malformed tree): the page ignores those.
 */
export function parsePreviewMessage(
  data: Parameters<typeof isRecord>[0],
): PreviewInboundMessage | undefined {
  return isRenderMessage(data) ||
    isThemeMessage(data) ||
    isInspectMessage(data) ||
    isMinHeightMessage(data) ||
    isCaptureRequestMessage(data) ||
    isHelloMessage(data) ||
    isVariablesMessage(data)
    ? data
    : undefined;
}

export function previewHelloMessage(): PreviewHelloMessage {
  return { channel: PREVIEW_CHANNEL, type: "hello" };
}

export function previewReadyMessage(): PreviewReadyMessage {
  return { channel: PREVIEW_CHANNEL, type: "ready" };
}

export function previewResizeMessage(height: number): PreviewResizeMessage {
  return {
    channel: PREVIEW_CHANNEL,
    type: "resize",
    height: Math.ceil(height),
  };
}

export function previewErrorMessage(message: string): PreviewErrorMessage {
  return { channel: PREVIEW_CHANNEL, type: "error", message };
}

export function previewSelectMessage(
  path: string,
  atom?: PreviewAtom,
): PreviewSelectMessage {
  return atom
    ? { channel: PREVIEW_CHANNEL, type: "select", path, atom }
    : { channel: PREVIEW_CHANNEL, type: "select", path };
}

const ATOM_NAME = /^[a-z][a-zA-Z]{0,39}$/;
const ATOM_VARIANT = /^[\w?-]{1,80}$/;

function parsePreviewAtom(
  value: JsonValue | undefined,
): PreviewAtom | undefined {
  if (!isObjectValue(value)) return undefined;
  const { atom, variant } = value;
  return isString(atom) &&
    isString(variant) &&
    ATOM_NAME.test(atom) &&
    ATOM_VARIANT.test(variant)
    ? { atom, variant }
    : undefined;
}

export function previewLayoutMessage(
  blocks: PreviewBlockRect[],
  renderId?: number,
): PreviewLayoutMessage {
  return {
    channel: PREVIEW_CHANNEL,
    type: "layout",
    blocks,
    ...(renderId !== undefined && { renderId }),
  };
}

export function previewTextMessage(
  text: Omit<PreviewTextMessage, "channel" | "type">,
): PreviewTextMessage {
  return { channel: PREVIEW_CHANNEL, type: "text", ...text };
}

export function previewSelectPageMessage(): PreviewSelectPageMessage {
  return { channel: PREVIEW_CHANNEL, type: "select-page" };
}

export function previewNavigateMessage(
  id: string,
  record?: string,
): PreviewNavigateMessage {
  return record === undefined
    ? { channel: PREVIEW_CHANNEL, type: "navigate", id }
    : { channel: PREVIEW_CHANNEL, type: "navigate", id, record };
}

export function previewEscapeMessage(): PreviewEscapeMessage {
  return { channel: PREVIEW_CHANNEL, type: "escape" };
}

export function previewPressMessage(button: number): PreviewPressMessage {
  return { channel: PREVIEW_CHANNEL, type: "press", button };
}

export function previewSectionEditMessage(
  edit: MockupSectionEdit,
): PreviewSectionEditMessage {
  return { channel: PREVIEW_CHANNEL, type: "section-edit", edit };
}

/** Parent → iframe constructors, for the page that embeds the preview. */
export function previewRenderMessage(
  state: Omit<PreviewRenderMessage, "channel" | "type">,
): PreviewRenderMessage {
  return { channel: PREVIEW_CHANNEL, type: "render", ...state };
}

export function previewInspectMessage(enabled: boolean): PreviewInspectMessage {
  return { channel: PREVIEW_CHANNEL, type: "inspect", enabled };
}

export function previewMinHeightMessage(
  height: number,
): PreviewMinHeightMessage {
  return { channel: PREVIEW_CHANNEL, type: "min-height", height };
}

/** The fields of a posted message the outbound parsers read, unchecked. */
interface PostedFields {
  height?: JsonValue;
  message?: JsonValue;
  path?: JsonValue;
  blocks?: JsonValue;
  text?: JsonValue;
  rect?: JsonValue;
  font?: JsonValue;
  id?: JsonValue;
  record?: JsonValue;
  button?: JsonValue;
  edit?: JsonValue;
  renderId?: JsonValue;
  atom?: JsonValue;
}

const OUTBOUND_PARSERS: Record<
  Extract<Parameters<typeof Object.hasOwn>[1], string>,
  (data: PostedFields) => PreviewOutboundMessage | undefined
> = {
  ready: () => previewReadyMessage(),
  resize: ({ height }) =>
    isNumber(height) && Number.isFinite(height)
      ? { channel: PREVIEW_CHANNEL, type: "resize", height }
      : undefined,
  error: ({ message }) =>
    isString(message) ? previewErrorMessage(message) : undefined,
  select: ({ path, atom }) =>
    isString(path)
      ? previewSelectMessage(path, parsePreviewAtom(atom))
      : undefined,
  layout: ({ blocks, renderId }) => {
    const parsed = parseBlockRects(blocks);
    if (!parsed || (renderId !== undefined && !isNumber(renderId))) {
      return undefined;
    }
    return previewLayoutMessage(parsed, renderId);
  },
  text: ({ path, text, rect, font }) => {
    const box = parseRect(rect);
    const style = parseFont(font);
    return isString(path) && isString(text) && box && style
      ? previewTextMessage({ path, text, rect: box, font: style })
      : undefined;
  },
  "select-page": () => previewSelectPageMessage(),
  navigate: ({ id, record }) =>
    isString(id) && (record === undefined || isString(record))
      ? previewNavigateMessage(id, record)
      : undefined,
  escape: () => previewEscapeMessage(),
  "section-edit": ({ edit }) => {
    const parsed = parseSectionEdit(edit);
    return parsed ? previewSectionEditMessage(parsed) : undefined;
  },
  press: ({ button }) =>
    isNumber(button) && Number.isInteger(button)
      ? previewPressMessage(button)
      : undefined,
  capture: parseCaptureAnswer,
};

/**
 * The message the embedded preview posted in `data`, or undefined for anything
 * else a window receives (another channel, an unknown or malformed message):
 * the embedding page ignores those.
 */
export function parsePreviewOutboundMessage(
  data: JsonValue | undefined,
): PreviewOutboundMessage | undefined {
  if (!isObjectValue(data) || data.channel !== PREVIEW_CHANNEL) {
    return undefined;
  }
  const type = data.type;
  if (!isString(type) || !Object.hasOwn(OUTBOUND_PARSERS, type))
    return undefined;
  return OUTBOUND_PARSERS[type]?.(data);
}
