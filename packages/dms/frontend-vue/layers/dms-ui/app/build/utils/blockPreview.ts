/**
 * The block preview's contract: the tree a docs site or a chat hands
 * `DmsBlockPreview`, the `?state=` parameter carrying it, the `postMessage`
 * protocol of the embedded page, and the allowlist resolution that keeps the
 * preview to registered blocks reading relative URLs.
 *
 * @packageDocumentation
 */

import {
  isString,
  isBoolean,
  isNumber,
} from "../../../../dms-core/app/utils/type-check";
import { decodeBase64Url, encodeBase64Url } from "./base64Url";
import {
  isJsonWritable,
  isWritableObject,
  type JsonObject,
  type JsonWritable,
  type JsonWritableObject,
} from "./json";
import { isOptionalString, isRecord } from "./recordGuards";
import { unsafeKeyOf, unsafePartKey } from "./renderSafety";
import { LIVE_API_PREFIX } from "./previewFixturesOnly";
import {
  findRefusedOption,
  FIXTURES_OPTION_RULES,
  LIVE_OPTION_RULES,
  OPTION_RULES,
  type OptionRule,
} from "./previewOptionRules";

/**
 * A block the project's own page serves: the compiler marks it on a node it
 * reads from the page registry, and the preview draws it as that page does,
 * with the page's id and the block's key, its calls reaching the page's routes.
 */
export type PreviewLive = {
  /** The registered page's full id. */
  page: string;
  /** The path under which the page serves its block routes. */
  api: string;
  /** The block's key in the page. */
  key: string;
};

/** A block of a preview tree, named by its registry type or component name. */
export interface PreviewNode {
  /** Block registry type, e.g. `KpiCard`. Wins over `componentName`. */
  type?: string;
  /** Component a registered block type emits, e.g. `dms-kpi-card`. */
  componentName?: string;
  options?: JsonWritableObject;
  children?: PreviewChildNode[];
  /** Set on a real block of a registered page: it is drawn by its own `componentName`, not matched against the block types. */
  live?: PreviewLive;
}

/** A child of a container block, with what a page child carries besides. */
export interface PreviewChildNode extends PreviewNode {
  id?: string;
  slot?: string;
  colSpan?: number;
}

export type PreviewTree = PreviewNode | PreviewNode[];

export type PreviewTheme = "light" | "dark";

/** What `?state=` carries, as base64url-encoded JSON. */
export interface PreviewState {
  tree: PreviewTree;
  theme?: PreviewTheme;
  locale?: string;
  /** Pads the blocks off the frame's edges. Defaults to true. */
  padding?: boolean;
  /** Paints no background, so the embedding page shows through. */
  transparent?: boolean;
}

/** Where a block's options name the slots of its children, as `Tab`'s `items[].slot`. */
export interface PreviewDynamicSlots {
  /** Dotted path to the option array holding the slot descriptors. */
  optionPath: string;
  /** Property of each descriptor holding the slot id. */
  idKey: string;
}

/** What the preview knows of one registered block type. */
export interface PreviewBlockType {
  componentName: string;
  /** Options the factory sets whatever its caller passes. */
  fixedOptions?: JsonObject;
  /** Takes a controller class: drawn only when built from a route instead. */
  needsController?: boolean;
  /** The named slots its children may fill, besides the default one. */
  slots?: string[];
  dynamicSlots?: PreviewDynamicSlots;
}

export type PreviewBlockTypes = Record<string, PreviewBlockType>;

export type PreviewIssueKey =
  | "unknown_block"
  | "unknown_component"
  | "needs_backend"
  | "unsafe_url"
  | "unsafe_method"
  | "unsafe_option"
  | "undeclared_slot"
  | "invalid_sketch"
  | "invalid_prop"
  | "invalid_node"
  | "too_many_nodes"
  | "too_deep"
  | "invalid_use";

/** Node type of a sketch: static HTML of a part that is not a DMS block. */
export const SKETCH_NODE_TYPE = "sketch";

/** Node type of the window a page state opens over its page, its blocks as children. */
export const WINDOW_NODE_TYPE = "window";

/** The windows a page state opens. */
const PREVIEW_WINDOWS = ["modal", "drawer", "popover", "panel"] as const;

/** The window a page state opens, as {@link resolvePreviewTree} reads it. */
export interface PreviewWindow {
  type: (typeof PREVIEW_WINDOWS)[number];
  title: string;
  description?: string;
}

export const SKETCH_DEFAULT_HEIGHT_PX = 320;
export const SKETCH_MIN_HEIGHT_PX = 80;
export const SKETCH_MAX_HEIGHT_PX = 3000;
export const SKETCH_CAPTION_MAX_LENGTH = 200;

/** The options of a sketch node, as {@link resolvePreviewTree} reads them. */
export interface PreviewSketch {
  html: string;
  css?: string;
  /** Frame height in CSS pixels, within the sketch bounds. */
  height: number;
  caption?: string;
}

/** Why a node is drawn as an inline notice instead of its block. */
export interface PreviewIssue {
  key: PreviewIssueKey;
  /** The block type, or the name that matched none. */
  name: string;
  /** The option value refused, for the `unsafe_*` issues. */
  value?: string;
}

/** A node checked against the allowlist, ready to map onto a page tree. */
export interface PreviewResolvedNode {
  id: string;
  componentName?: string;
  options: JsonWritableObject;
  children: PreviewResolvedNode[];
  slot?: string;
  colSpan?: number;
  issue?: PreviewIssue;
  /** Set on a sketch node, which has no component. */
  sketch?: PreviewSketch;
  /** Set on a window node, which has no component: its blocks are its children. */
  window?: PreviewWindow;
  /** Set on a real block of a registered page. */
  live?: PreviewLive;
}

export const PREVIEW_THEMES: readonly PreviewTheme[] = ["light", "dark"];

/** What every layout path of a preview tree starts with: `block-<root index>`. */
export const PREVIEW_ROOT_ID_PREFIX = "block-";
const ROUTE_SOURCE_OPTION = "source";

/** Whether `value` is the mark of a real block: its page, the API path of that page and the block's key. */
export function isPreviewLive(value: JsonWritable | undefined): boolean {
  return (
    isWritableObject(value) &&
    isString(value.page) &&
    isString(value.key) &&
    isString(value.api) &&
    value.api.startsWith(LIVE_API_PREFIX)
  );
}

function isPreviewNode(
  value: JsonWritable,
): value is JsonWritableObject & PreviewNode {
  if (!isWritableObject(value)) return false;
  if (!isOptionalString(value.type)) return false;
  if (!isOptionalString(value.componentName)) return false;
  if (value.options !== undefined && !isWritableObject(value.options))
    return false;
  if (value.live !== undefined && !isPreviewLive(value.live)) return false;
  if (value.children === undefined) return true;
  return Array.isArray(value.children) && value.children.every(isPreviewNode);
}

function isTreeValue(value: JsonWritable): value is JsonWritable & PreviewTree {
  return Array.isArray(value)
    ? value.every(isPreviewNode)
    : isPreviewNode(value);
}

/** Whether `value` is JSON, and a node or a list of nodes. */
export function isPreviewTree(value: unknown): value is PreviewTree {
  return isJsonWritable(value) && isTreeValue(value);
}

export function isPreviewTheme(value: unknown): value is PreviewTheme {
  const themes: readonly unknown[] = PREVIEW_THEMES;
  return themes.includes(value);
}

function isPreviewState(value: unknown): value is PreviewState {
  return (
    isJsonWritable(value) &&
    isWritableObject(value) &&
    value.tree !== undefined &&
    isTreeValue(value.tree) &&
    (value.theme === undefined || isPreviewTheme(value.theme)) &&
    (value.locale === undefined || isString(value.locale)) &&
    (value.padding === undefined || isBoolean(value.padding)) &&
    (value.transparent === undefined || isBoolean(value.transparent))
  );
}

/** The `?state=` value carrying `state`: base64url of its UTF-8 JSON. */
export function encodePreviewState(state: PreviewState): string {
  return encodeBase64Url(JSON.stringify(state));
}

function withoutLiveChild(node: PreviewChildNode): PreviewChildNode {
  const { live: _live, children, ...rest } = node;
  return {
    ...rest,
    ...(children && { children: children.map(withoutLiveChild) }),
  };
}

/**
 * `tree` with the mark of a real block taken off every node, so each is held
 * to the registered block types like any node an embedding page writes. A real
 * block names the component and the page it is drawn from, which only the
 * mockup viewer, from the same origin, may choose.
 */
export function withoutLiveNodes(tree: PreviewTree): PreviewTree {
  return Array.isArray(tree)
    ? tree.map(withoutLiveChild)
    : withoutLiveChild(tree);
}

/**
 * The state a `?state=` value carries, or undefined when it is not one. Its
 * tree holds no real block: `?state=` is written by whoever links the frame.
 */
export function decodePreviewState(param: string): PreviewState | undefined {
  try {
    const state: unknown = JSON.parse(decodeBase64Url(param));
    return isPreviewState(state)
      ? { ...state, tree: withoutLiveNodes(state.tree) }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Same comparison as the engine's: case, separators and `dms` prefix aside. */
function normalizeComponentName(name: string): string {
  return name
    .replace(/^dms[-_]?/i, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

interface MatchedBlockType {
  name: string;
  blockType: PreviewBlockType;
}

function matchBlockType(
  node: PreviewNode,
  blockTypes: PreviewBlockTypes,
): MatchedBlockType | undefined {
  if (node.type) {
    const blockType = Object.hasOwn(blockTypes, node.type)
      ? blockTypes[node.type]
      : undefined;
    return blockType ? { name: node.type, blockType } : undefined;
  }
  if (!node.componentName) return undefined;
  const wanted = normalizeComponentName(node.componentName);
  const match = Object.entries(blockTypes).find(
    ([, blockType]) =>
      normalizeComponentName(blockType.componentName) === wanted,
  );
  return match ? { name: match[0], blockType: match[1] } : undefined;
}

/**
 * Whether a block that takes a controller was built from a route instead
 * (`TableView.fromSource`): it reads `source.fetchUrl`, which a preview can
 * call like any other block's URL.
 */
function readsRouteSource(options: JsonWritableObject): boolean {
  const source = options[ROUTE_SOURCE_OPTION];
  return isRecord(source) && isString(source.fetchUrl);
}

const MOCKUP_ROWS_ROUTE =
  /^\/api\/mockup\/[^/]+\/(?:[^/]+\/)*fixtures\/[^/?]+\/rows$/;

function readsOneRecord(options: JsonWritableObject): boolean {
  return !options.submitUrl && isString(options.fetchUrl);
}

function createsIntoMockupRows(options: JsonWritableObject): boolean {
  return (
    options.kind === "create" &&
    !options.fetchUrl &&
    isString(options.submitUrl) &&
    MOCKUP_ROWS_ROUTE.test(options.submitUrl)
  );
}

function drawsFormWithoutBackend(
  blockType: PreviewBlockType,
  options: JsonWritableObject,
): boolean {
  return (
    blockType.componentName === "dms-form-block" &&
    Array.isArray(options.fields) &&
    (readsOneRecord(options) || createsIntoMockupRows(options))
  );
}

/** What a tree is resolved against: the block types, and the rules a node the spec or an embedding page writes is held to. */
interface ResolveContext {
  blockTypes: PreviewBlockTypes;
  rules: readonly OptionRule[];
}

function issueFor(
  match: MatchedBlockType,
  options: JsonWritableObject,
  rules: readonly OptionRule[],
): PreviewIssue | undefined {
  if (
    match.blockType.needsController &&
    !readsRouteSource(options) &&
    !drawsFormWithoutBackend(match.blockType, options)
  ) {
    return { key: "needs_backend", name: match.name };
  }
  const refused = findRefusedOption(options, rules);
  if (refused) {
    return { key: refused.issue, name: match.name, value: refused.value };
  }
  const option = unsafeKeyOf(options) ?? unsafePartKey(options);
  return option
    ? { key: "unsafe_option", name: match.name, value: option }
    : undefined;
}

function readOptionPath(
  options: JsonWritableObject,
  path: string,
): JsonWritable | undefined {
  return path
    .split(".")
    .reduce<JsonWritable | undefined>(
      (value, key) => (isRecord(value) ? value[key] : undefined),
      options,
    );
}

function declaredSlots(
  blockType: PreviewBlockType,
  options: JsonWritableObject,
): Set<string> | undefined {
  const dynamic = blockType.dynamicSlots;
  if (!blockType.slots && !dynamic) return undefined;
  const slots = new Set(blockType.slots);
  if (!dynamic) return slots;
  const descriptors = readOptionPath(options, dynamic.optionPath);
  if (!Array.isArray(descriptors)) return slots;
  for (const descriptor of descriptors) {
    const id =
      isRecord(descriptor) && Object.hasOwn(descriptor, dynamic.idKey)
        ? descriptor[dynamic.idKey]
        : undefined;
    if (isString(id)) slots.add(id);
  }
  return slots;
}

interface SlotParent {
  name: string;
  slots?: Set<string>;
}

function clampSketchHeight(height: JsonWritable | undefined): number {
  if (!isNumber(height) || !Number.isFinite(height)) {
    return SKETCH_DEFAULT_HEIGHT_PX;
  }
  return Math.min(
    SKETCH_MAX_HEIGHT_PX,
    Math.max(SKETCH_MIN_HEIGHT_PX, Math.round(height)),
  );
}

/**
 * The sketch a node's options describe, or undefined when they hold no `html`
 * string. The other options are optional: a wrong type falls back to the
 * default instead of refusing the sketch.
 */
function parseSketch(
  options: JsonWritableObject | undefined,
): PreviewSketch | undefined {
  if (!options || !isString(options.html)) return undefined;
  const sketch: PreviewSketch = {
    html: options.html,
    height: clampSketchHeight(options.height),
  };
  if (isString(options.css)) sketch.css = options.css;
  if (isString(options.caption)) {
    sketch.caption = options.caption.slice(0, SKETCH_CAPTION_MAX_LENGTH);
  }
  return sketch;
}

function parseWindow(
  options: JsonWritableObject | undefined,
): PreviewWindow | undefined {
  if (!options || !isString(options.title)) return undefined;
  const type = PREVIEW_WINDOWS.find((name) => name === options.type);
  if (!type) return undefined;
  return {
    type,
    title: options.title,
    ...(isString(options.description) && { description: options.description }),
  };
}

function resolveWindowNode(
  node: PreviewChildNode,
  resolved: PreviewResolvedNode,
  context: ResolveContext,
): PreviewResolvedNode {
  const window = parseWindow(node.options);
  if (!window) {
    return {
      ...resolved,
      issue: { key: "invalid_node", name: WINDOW_NODE_TYPE },
    };
  }
  return {
    ...resolved,
    window,
    children: resolveChildren(node.children, context),
  };
}

function resolveSketchNode(
  node: PreviewNode,
  resolved: PreviewResolvedNode,
): PreviewResolvedNode {
  const sketch = parseSketch(node.options);
  if (sketch) resolved.sketch = sketch;
  else resolved.issue = { key: "invalid_sketch", name: SKETCH_NODE_TYPE };
  return resolved;
}

/**
 * A real block of a registered page: it is no spec option, so it is not
 * matched against the block types and may take a controller. Its URLs are held
 * to {@link LIVE_OPTION_RULES}: a relative path or a row or route template,
 * loaded as its page declares. Its component is drawn only if the dashboard registers it, as
 * a served page's is (`BlockPreview`); the frame takes no live node from an
 * embedding page.
 */
function resolveLiveNode(
  node: PreviewChildNode,
  live: PreviewLive,
  placement: PreviewResolvedNode,
  context: ResolveContext,
): PreviewResolvedNode {
  const options = node.options ?? {};
  if (!node.componentName) {
    return { ...placement, issue: { key: "unknown_block", name: live.key } };
  }
  const refused = findRefusedOption(options, LIVE_OPTION_RULES);
  if (refused) {
    return {
      ...placement,
      issue: {
        key: refused.issue,
        name: node.componentName,
        value: refused.value,
      },
    };
  }
  return {
    ...placement,
    options,
    live,
    componentName: node.componentName,
    children: resolveChildren(node.children, context),
  };
}

function resolveNode(
  node: PreviewChildNode,
  id: string,
  context: ResolveContext,
): PreviewResolvedNode {
  const placement: PreviewResolvedNode = { id, options: {}, children: [] };
  if (node.slot) placement.slot = node.slot;
  if (node.colSpan !== undefined) placement.colSpan = node.colSpan;
  if (node.type === SKETCH_NODE_TYPE) return resolveSketchNode(node, placement);
  if (node.type === WINDOW_NODE_TYPE) {
    return resolveWindowNode(node, placement, context);
  }
  if (node.live) return resolveLiveNode(node, node.live, placement, context);

  const match = matchBlockType(node, context.blockTypes);
  if (!match) {
    const name = node.type ?? node.componentName ?? "";
    return { ...placement, issue: { key: "unknown_block", name } };
  }
  const options = { ...node.options, ...match.blockType.fixedOptions };
  const issue = issueFor(match, options, context.rules);
  if (issue) return { ...placement, issue };
  const parent: SlotParent = {
    name: match.name,
    slots: declaredSlots(match.blockType, options),
  };
  return {
    ...placement,
    options,
    children: resolveChildren(node.children, context, parent),
    componentName: match.blockType.componentName,
  };
}

function issueInDefaultSlot(
  id: string,
  issue: PreviewIssue,
): PreviewResolvedNode {
  return { id, options: {}, children: [], issue };
}

function resolveChildren(
  children: PreviewChildNode[] | undefined,
  context: ResolveContext,
  parent?: SlotParent,
): PreviewResolvedNode[] {
  return (children ?? []).map((child, index) => {
    const id = child.id ?? String(index);
    if (child.slot && parent?.slots && !parent.slots.has(child.slot)) {
      return issueInDefaultSlot(id, {
        key: "undeclared_slot",
        name: parent.name,
        value: child.slot,
      });
    }
    return resolveNode(child, id, context);
  });
}

/** How a tree is resolved. */
export interface PreviewResolveOptions {
  /**
   * The frame is a mockup's, drawn on fixtures with the site's own API open to
   * its connections: a node that is not a real block of a registered page is
   * then refused a URL under that API, the mockup's own routes aside.
   */
  fixturesOnly?: boolean;
}

/**
 * Checks a tree against the registered block types: each node becomes the
 * component its type emits, with the factory's fixed options merged over its
 * own, or carries the issue that keeps it from being drawn. A node that is
 * not a real block of a registered page never resolves to a component that is
 * not a registered block.
 */
export function resolvePreviewTree(
  tree: PreviewTree,
  blockTypes: PreviewBlockTypes,
  { fixturesOnly = false }: PreviewResolveOptions = {},
): PreviewResolvedNode[] {
  const roots = Array.isArray(tree) ? tree : [tree];
  const context: ResolveContext = {
    blockTypes,
    rules: fixturesOnly ? FIXTURES_OPTION_RULES : OPTION_RULES,
  };
  return roots.map((root, index) =>
    resolveNode(root, `${PREVIEW_ROOT_ID_PREFIX}${index}`, context),
  );
}

/** The layout path of every real block of a registered page in `tree`, as {@link resolvePreviewTree} names its nodes. */
export function livePaths(tree: PreviewTree): Set<string> {
  const paths = new Set<string>();
  const visit = (node: PreviewChildNode, path: string): void => {
    if (node.live) paths.add(path);
    node.children?.forEach((child, index) =>
      visit(child, `${path}.${child.id ?? String(index)}`),
    );
  };
  (Array.isArray(tree) ? tree : [tree]).forEach((root, index) =>
    visit(root, `${PREVIEW_ROOT_ID_PREFIX}${index}`),
  );
  return paths;
}

/** Every issue of a resolved tree, depth first. */
export function collectPreviewIssues(
  nodes: PreviewResolvedNode[],
): PreviewIssue[] {
  return nodes.flatMap((node) => [
    ...(node.issue ? [node.issue] : []),
    ...collectPreviewIssues(node.children),
  ]);
}
