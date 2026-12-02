/**
 * The block preview's contract: the tree a docs site or a chat hands
 * `DmsBlockPreview`, the `?state=` parameter carrying it, the `postMessage`
 * protocol of the embedded page, and the allowlist resolution that keeps the
 * preview to registered blocks reading relative URLs.
 *
 * @packageDocumentation
 */

import {
  isObject,
  isString,
  isBoolean,
  isNumber,
} from "../../../../dms-core/app/utils/type-check";
import {
  isJsonWritable,
  isWritableObject,
  type JsonObject,
  type JsonWritable,
  type JsonWritableObject,
} from "./json";
import {
  LIVE_API_PREFIX,
  MOCKUP_ROUTES,
  SITE_API_ROUTES,
} from "./previewFixturesOnly";
import { startsWithUrlToken } from "./urlVariables";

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

/** What the preview knows of one registered block type. */
export interface PreviewBlockType {
  componentName: string;
  /** Options the factory sets whatever its caller passes. */
  fixedOptions?: JsonObject;
  /** Takes a controller class: drawn only when built from a route instead. */
  needsController?: boolean;
}

export type PreviewBlockTypes = Record<string, PreviewBlockType>;

export type PreviewIssueKey =
  | "unknown_block"
  | "needs_backend"
  | "unsafe_url"
  | "unsafe_method"
  | "invalid_sketch";

/** Node type of a sketch: static HTML of a part that is not a DMS block. */
export const SKETCH_NODE_TYPE = "sketch";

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
  /** Set on a real block of a registered page. */
  live?: PreviewLive;
}

export const PREVIEW_THEMES: readonly PreviewTheme[] = ["light", "dark"];

/** What every layout path of a preview tree starts with: `block-<root index>`. */
export const PREVIEW_ROOT_ID_PREFIX = "block-";
const RELATIVE_PATH_PATTERN = /^\/(?![/\\])/;
const SAFE_METHODS = new Set(["GET", "HEAD"]);
const ROUTE_SOURCE_OPTION = "source";
const BASE64_PADDING_LENGTH = 4;

function isRecord(
  value: Parameters<typeof isObject>[0],
): value is Record<string, unknown> {
  return isObject(value) && value !== null && !Array.isArray(value);
}

function isOptionalString(value: Parameters<typeof isString>[0]): boolean {
  return value === undefined || isString(value);
}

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

function bytesToBinary(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
}

function binaryToBytes(binary: string): Uint8Array {
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** The `?state=` value carrying `state`: base64url of its UTF-8 JSON. */
export function encodePreviewState(state: PreviewState): string {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  return btoa(bytesToBinary(bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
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
    const base64 = param.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64.padEnd(
      Math.ceil(base64.length / BASE64_PADDING_LENGTH) * BASE64_PADDING_LENGTH,
      "=",
    );
    const json = new TextDecoder().decode(binaryToBytes(atob(padded)));
    const state: unknown = JSON.parse(json);
    return isPreviewState(state)
      ? { ...state, tree: withoutLiveNodes(state.tree) }
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A URL a block may fetch from the preview: a path of this site. Anything
 * with a scheme or a host (`https://…`, `//host/…`, `/\host`) would let an
 * embedding page make the preview call out with the visitor's cookies.
 */
export function isRelativePath(url: string): boolean {
  return RELATIVE_PATH_PATTERN.test(url);
}

/** A method a block may load with: it reads, so loading the page changes nothing. */
export function isReadMethod(method: string): boolean {
  return SAFE_METHODS.has(method.toUpperCase());
}

interface OptionRule {
  issue: PreviewIssueKey;
  /** Matches the option keys the rule applies to. */
  key: RegExp;
  isAllowed: (value: string) => boolean;
}

const FRAME_ORIGIN = "http://frame.invalid";

/**
 * Whether `url`, a path of this site, reaches a route of the site's API that
 * is not the mockup's own, as the browser resolves it: dot segments and
 * percent-encoding applied, so `/api/mockup/../users` and `/%61pi/users` are
 * the `/api/users` they request. A URL that does not parse reaches it.
 */
export function reachesSiteApi(url: string): boolean {
  try {
    const decoded = decodeURIComponent(new URL(url, FRAME_ORIGIN).pathname);
    const { pathname } = new URL(decoded, FRAME_ORIGIN);
    return (
      !pathname.startsWith(MOCKUP_ROUTES) &&
      SITE_API_ROUTES.some((route) => pathname.startsWith(route))
    );
  } catch {
    return true;
  }
}

/**
 * What a tree an embedding page hands over may not make the preview do with
 * the visitor's session: call another site, or write on load (`fetchUrl`
 * read with `POST`). A user action (a form's submit) stays the user's.
 */
function optionRules(isUrlAllowed: (url: string) => boolean): OptionRule[] {
  return [
    urlRule(isUrlAllowed),
    { issue: "unsafe_method", key: /urlmethod$/i, isAllowed: isReadMethod },
  ];
}

function urlRule(isAllowed: (url: string) => boolean): OptionRule {
  return { issue: "unsafe_url", key: /(url|^location)$/i, isAllowed };
}

/** The rules of a node the spec or an embedding page writes: relative paths, read on load. */
const OPTION_RULES = optionRules(isRelativePath);

/** The rules of such a node in a fixtures-only frame, which also keeps it off the routes of the site's API but the mockup's own. */
const FIXTURES_OPTION_RULES = optionRules(
  (url) => isRelativePath(url) && !reachesSiteApi(url),
);

/**
 * The rules of a real block of a registered page: the URLs it may read are the
 * relative paths of its page and its module, and the templates its block fills
 * per row or per route (`{{row.invoiceUrl}}`), which start with a token and so
 * name no foreign address themselves. A foreign literal stays refused. It loads
 * with the method its page declares, as on the real page: a list read with
 * `POST`, as the members table is.
 */
const LIVE_OPTION_RULES = [
  urlRule((url) => isRelativePath(url) || startsWithUrlToken(url)),
];

/** An option value the preview refuses, with the rule refusing it. */
export interface RefusedOption {
  issue: PreviewIssueKey;
  value: string;
}

function refuseEntry(
  key: string,
  entry: Parameters<typeof isString>[0],
  rules: readonly OptionRule[],
): RefusedOption | undefined {
  if (!isString(entry) || entry === "") return undefined;
  const rule = rules.find(
    (candidate) => candidate.key.test(key) && !candidate.isAllowed(entry),
  );
  return rule ? { issue: rule.issue, value: entry } : undefined;
}

/** The first option, at any depth, a rule of `rules` refuses: {@link OPTION_RULES} by default. */
export function findRefusedOption(
  value: Parameters<typeof isRecord>[0],
  rules: readonly OptionRule[] = OPTION_RULES,
): RefusedOption | undefined {
  const entries: Array<[string, unknown]> = Array.isArray(value)
    ? value.map((entry) => ["", entry])
    : isRecord(value)
      ? Object.entries(value)
      : [];
  for (const [key, entry] of entries) {
    const refused =
      refuseEntry(key, entry, rules) ?? findRefusedOption(entry, rules);
    if (refused) return refused;
  }
  return undefined;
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

/**
 * Whether a resource form was serialized with its fields and the URL of the
 * record it reads, and saves nowhere: drawn like a `Form`, its `fetchUrl`
 * checked by {@link OPTION_RULES} like any other block's URL.
 */
function readsSerializedForm(
  blockType: PreviewBlockType,
  options: JsonWritableObject,
): boolean {
  return (
    blockType.componentName === "dms-form-block" &&
    isString(options.fetchUrl) &&
    Array.isArray(options.fields) &&
    !options.submitUrl
  );
}

/** What a tree is resolved against: the block types, and the rules a node the spec or an embedding page writes is held to. */
interface ResolveContext {
  blockTypes: PreviewBlockTypes;
  rules: readonly OptionRule[];
}

function issueFor(
  node: PreviewNode,
  match: MatchedBlockType | undefined,
  options: JsonWritableObject,
  rules: readonly OptionRule[],
): PreviewIssue | undefined {
  if (!match) {
    return {
      key: "unknown_block",
      name: node.type ?? node.componentName ?? "",
    };
  }
  if (
    match.blockType.needsController &&
    !readsRouteSource(options) &&
    !readsSerializedForm(match.blockType, options)
  ) {
    return { key: "needs_backend", name: match.name };
  }
  const refused = findRefusedOption(options, rules);
  return refused
    ? { key: refused.issue, name: match.name, value: refused.value }
    : undefined;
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
  if (node.live) return resolveLiveNode(node, node.live, placement, context);

  const match = matchBlockType(node, context.blockTypes);
  const options = { ...node.options, ...match?.blockType.fixedOptions };
  const issue = issueFor(node, match, options, context.rules);
  if (issue) return { ...placement, issue };
  return {
    ...placement,
    options,
    children: resolveChildren(node.children, context),
    componentName: match?.blockType.componentName,
  };
}

function resolveChildren(
  children: PreviewChildNode[] | undefined,
  context: ResolveContext,
): PreviewResolvedNode[] {
  return (children ?? []).map((child, index) =>
    resolveNode(child, child.id ?? String(index), context),
  );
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

/** Every issue of a resolved tree, depth first. */
export function collectPreviewIssues(
  nodes: PreviewResolvedNode[],
): PreviewIssue[] {
  return nodes.flatMap((node) => [
    ...(node.issue ? [node.issue] : []),
    ...collectPreviewIssues(node.children),
  ]);
}
