import type { JsonValue } from "../../../../dms-core/app/types/json";
import {
  isBoolean,
  isNumber,
  isString,
} from "../../../../dms-core/app/utils/type-check";
import {
  isPreviewNavigation,
  type PreviewNavigation,
} from "./blockPreviewNavigation";
import { isObjectValue } from "./json";
import { isPreviewHeader, type PreviewHeader } from "./previewHeader";
import {
  parseBlockItemAddress,
  parseBlockRects,
  parseFont,
  parseItemRects,
  parseRect,
} from "./blockPreviewRects";
import type { BlockItemAddress } from "./blockItems";
import {
  isPreviewFixtureBatch,
  type PreviewFixtureBatch,
} from "./previewFixtureAnswers";
import {
  isPreviewTheme,
  isPreviewTree,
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

export * from "./blockPreviewChannel";
export * from "./blockPreviewCapture";

export { isPreviewNavigation } from "./blockPreviewNavigation";
export type {
  PreviewHiddenRows,
  PreviewNavigation,
  PreviewNavigationCategory,
  PreviewNavigationItem,
  PreviewNavigationModule,
  PreviewNavigationSection,
  PreviewSettingsNavGroup,
  PreviewSidebarWidget,
  PreviewStoreModule,
  PreviewStoreSetting,
  PreviewWorkspace,
} from "./blockPreviewNavigation";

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
  /**
   * What the blocks drawn are of: a render of the same scope patches them in
   * place, and one of another scope remounts them. A render with none
   * remounts them, as every render did before scopes.
   */
  scope?: string;
  /**
   * The fixtures the page reads, which the frame answers its blocks' reads
   * from with no request; the previous ones stay when absent.
   */
  fixtures?: PreviewFixtureBatch;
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
 * Parent → iframe: the pointer was pressed in the parent's document, outside
 * the frame, which the frame's own document never sees. The frame closes the
 * menus and popovers it holds open, as a press of its own outside them would.
 */
export interface PreviewDismissMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "dismiss";
}

export type PreviewInboundMessage =
  | PreviewRenderMessage
  | PreviewThemeMessage
  | PreviewInspectMessage
  | PreviewMinHeightMessage
  | PreviewDismissMessage
  | PreviewCaptureRequestMessage;

/** Iframe → parent: mounted, ready for `render`. */
export interface PreviewReadyMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "ready";
}

/**
 * Iframe → parent: the render that named this `scope` is drawn: no block of it
 * is still loading its first answer and the fonts are loaded. Posted once per
 * render that names a scope, whether the preview inspects or not, and not for
 * a render another replaced before it settled; a frame that cannot draw says
 * nothing, which the parent bounds with a time limit.
 */
export interface PreviewDrawnMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "drawn";
  /** The `scope` of the render this acknowledges. */
  scope: string;
  /** The `renderId` the render carried, which tells two renders of one scope apart. */
  renderId?: number;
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
  /** The item of the block's static items the click landed in; absent for a click on the block itself. */
  item?: BlockItemAddress;
}

/** Where one block of the preview sits. */
export interface PreviewBlockRect {
  /** Layout path of the block, as `select` names it. */
  path: string;
  rect: PreviewRect;
}

/** Where one static item of a list block sits. */
export interface PreviewItemRect extends BlockItemAddress {
  /** Layout path of the block that draws the item, as `select` names it. */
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
  /** Where the static items of the list blocks sit; apart from `blocks`, which a drop lands among. Absent when no block draws one. */
  items?: PreviewItemRect[];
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

/** Iframe → parent: the workspace switcher picked a tenant, by its id. */
export interface PreviewTenantMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "tenant";
  id: string;
}

/** Iframe → parent: the sidebar's Modules button, or its Back entry inside a module, was picked: the module store is wanted. */
export interface PreviewModulesMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "modules";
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

/**
 * Iframe → parent: Ctrl or ⌘ and the wheel, or a pinch, turned over the page,
 * which the parent's own document never sees. The preview keeps the browser
 * from zooming the page itself. The wheel's deltas are as the event gave
 * them, `deltaMode` included; `x` and `y` are the pointer's, in the frame's
 * document.
 */
export interface PreviewZoomMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "zoom";
  deltaX: number;
  deltaY: number;
  /** `WheelEvent.deltaMode`: 0 pixels, 1 lines, 2 pages. */
  deltaMode: number;
  x: number;
  y: number;
}

export type PreviewOutboundMessage =
  | PreviewReadyMessage
  | PreviewDrawnMessage
  | PreviewResizeMessage
  | PreviewErrorMessage
  | PreviewSelectMessage
  | PreviewLayoutMessage
  | PreviewTextMessage
  | PreviewSelectPageMessage
  | PreviewNavigateMessage
  | PreviewTenantMessage
  | PreviewModulesMessage
  | PreviewEscapeMessage
  | PreviewSectionEditMessage
  | PreviewPressMessage
  | PreviewZoomMessage
  | PreviewCaptureAnswer;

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
    hasRenderData(value.scope, value.fixtures, value.renderId)
  );
}

/** Whether the scope, the fixtures and the id of a `render`, when it has them, are well formed. */
function hasRenderData(
  scope: Parameters<typeof isString>[0],
  fixtures: Parameters<typeof isPreviewFixtureBatch>[0],
  renderId: Parameters<typeof isNumber>[0],
): boolean {
  return (
    (scope === undefined || isString(scope)) &&
    (fixtures === undefined || isPreviewFixtureBatch(fixtures)) &&
    (renderId === undefined || isNumber(renderId))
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

function isDismissMessage(
  value: Parameters<typeof isRecord>[0],
): value is PreviewDismissMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "dismiss"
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
    isDismissMessage(data) ||
    isCaptureRequestMessage(data)
    ? data
    : undefined;
}

export function previewReadyMessage(): PreviewReadyMessage {
  return { channel: PREVIEW_CHANNEL, type: "ready" };
}

export function previewDrawnMessage(
  scope: string,
  renderId?: number,
): PreviewDrawnMessage {
  return {
    channel: PREVIEW_CHANNEL,
    type: "drawn",
    scope,
    ...(renderId !== undefined && { renderId }),
  };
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
  item?: BlockItemAddress,
): PreviewSelectMessage {
  return {
    channel: PREVIEW_CHANNEL,
    type: "select",
    path,
    ...(item && { item }),
  };
}

export function previewLayoutMessage(
  blocks: PreviewBlockRect[],
  renderId?: number,
  items?: PreviewItemRect[],
): PreviewLayoutMessage {
  return {
    channel: PREVIEW_CHANNEL,
    type: "layout",
    blocks,
    ...(items !== undefined && items.length > 0 && { items }),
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

export function previewTenantMessage(id: string): PreviewTenantMessage {
  return { channel: PREVIEW_CHANNEL, type: "tenant", id };
}

export function previewModulesMessage(): PreviewModulesMessage {
  return { channel: PREVIEW_CHANNEL, type: "modules" };
}

export function previewEscapeMessage(): PreviewEscapeMessage {
  return { channel: PREVIEW_CHANNEL, type: "escape" };
}

export function previewPressMessage(button: number): PreviewPressMessage {
  return { channel: PREVIEW_CHANNEL, type: "press", button };
}

export function previewZoomMessage(
  zoom: Omit<PreviewZoomMessage, "channel" | "type">,
): PreviewZoomMessage {
  return { channel: PREVIEW_CHANNEL, type: "zoom", ...zoom };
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

export function previewDismissMessage(): PreviewDismissMessage {
  return { channel: PREVIEW_CHANNEL, type: "dismiss" };
}

export function previewMinHeightMessage(
  height: number,
): PreviewMinHeightMessage {
  return { channel: PREVIEW_CHANNEL, type: "min-height", height };
}

/** The fields of a posted message the outbound parsers read, unchecked. */
interface PostedFields {
  scope?: JsonValue;
  height?: JsonValue;
  message?: JsonValue;
  path?: JsonValue;
  item?: JsonValue;
  blocks?: JsonValue;
  items?: JsonValue;
  text?: JsonValue;
  rect?: JsonValue;
  font?: JsonValue;
  id?: JsonValue;
  record?: JsonValue;
  button?: JsonValue;
  edit?: JsonValue;
  deltaX?: JsonValue;
  deltaY?: JsonValue;
  deltaMode?: JsonValue;
  x?: JsonValue;
  y?: JsonValue;
  renderId?: JsonValue;
}

/** The `WheelEvent.deltaMode` values: pixels, lines, pages. */
const WHEEL_DELTA_MODES: readonly number[] = [0, 1, 2];

function isFiniteNumber(value: JsonValue | undefined): value is number {
  return isNumber(value) && Number.isFinite(value);
}

const OUTBOUND_PARSERS: Record<
  Extract<Parameters<typeof Object.hasOwn>[1], string>,
  (data: PostedFields) => PreviewOutboundMessage | undefined
> = {
  ready: () => previewReadyMessage(),
  drawn: ({ scope, renderId }) =>
    isString(scope) && (renderId === undefined || isNumber(renderId))
      ? previewDrawnMessage(scope, renderId)
      : undefined,
  resize: ({ height }) =>
    isNumber(height) && Number.isFinite(height)
      ? { channel: PREVIEW_CHANNEL, type: "resize", height }
      : undefined,
  error: ({ message }) =>
    isString(message) ? previewErrorMessage(message) : undefined,
  select: ({ path, item }) => {
    if (!isString(path)) return undefined;
    if (item === undefined) return previewSelectMessage(path);
    const address = parseBlockItemAddress(item);
    return address ? previewSelectMessage(path, address) : undefined;
  },
  layout: ({ blocks, renderId, items }) => {
    const parsed = parseBlockRects(blocks);
    const boxes = parseItemRects(items);
    if (!parsed || !boxes || (renderId !== undefined && !isNumber(renderId))) {
      return undefined;
    }
    return previewLayoutMessage(parsed, renderId, boxes);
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
  tenant: ({ id }) => (isString(id) ? previewTenantMessage(id) : undefined),
  modules: () => previewModulesMessage(),
  escape: () => previewEscapeMessage(),
  "section-edit": ({ edit }) => {
    const parsed = parseSectionEdit(edit);
    return parsed ? previewSectionEditMessage(parsed) : undefined;
  },
  press: ({ button }) =>
    isNumber(button) && Number.isInteger(button)
      ? previewPressMessage(button)
      : undefined,
  zoom: ({ deltaX, deltaY, deltaMode, x, y }) =>
    isFiniteNumber(deltaX) &&
    isFiniteNumber(deltaY) &&
    isFiniteNumber(deltaMode) &&
    WHEEL_DELTA_MODES.includes(deltaMode) &&
    isFiniteNumber(x) &&
    isFiniteNumber(y)
      ? previewZoomMessage({ deltaX, deltaY, deltaMode, x, y })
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
