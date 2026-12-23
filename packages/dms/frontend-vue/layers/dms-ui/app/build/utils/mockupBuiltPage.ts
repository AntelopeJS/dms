import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isBoolean, isString } from "../../../../dms-core/app/utils/type-check";
import type { PreviewRect } from "./blockPreviewMessages";
import { PREVIEW_ROOT_ID_PREFIX } from "./blockPreview";
import type { MockupPageState } from "./mockup";
import type { BuildPlanChange } from "./mockupBuildPlan";
import type { CapturedLayout } from "./mockupCaptures";
import {
  isRegisteredPage,
  liveNodeOf,
  type MockupRegisteredPage,
} from "./mockupSettings";
import {
  isHeaderColor,
  isHeaderVariant,
  type PreviewHeaderAction,
} from "./previewHeader";
import type { PreviewPageLayoutType } from "./previewPageLayout";
import { isOptionalString, isRecord } from "./recordGuards";

/** The end of the route that reads the app's page of a mockup page: `/built/<page>`. */
export const MOCKUP_BUILT_SUFFIX = "/built";

/** Why the app has no page to draw: no running module registers it, or its URL names a record its blocks read. */
export type BuiltPageMissing = "not_served" | "needs_record";

/** A page of the app as its layout frames it. */
interface ServedPage extends MockupRegisteredPage {
  /** The component of its layout, such as `dms-settings-layout`. */
  layout?: string;
  /** The options of that layout. */
  frame: Record<string, boolean>;
  headerActions: PreviewHeaderAction[];
}

/** What the server answers of the app's page a mockup page copies or extends. */
export type BuiltPageAnswer =
  | { kind: "page"; page: ServedPage }
  | { kind: "none"; reason: BuiltPageMissing };

const LAYOUT_OF: ReadonlyMap<string | undefined, PreviewPageLayoutType> =
  new Map([
    ["dms-settings-layout", "settings"],
    ["dms-empty-layout", "empty"],
  ]);

/** Starts the id of the app's page a mockup page is drawn beside: no spec page has such an id. */
const BUILT_PAGE_PREFIX = "~built/";

export function builtPageId(page: string): string {
  return `${BUILT_PAGE_PREFIX}${page}`;
}

/** The page of the mockup {@link builtPageId} made `id` for; undefined for the id of a page of the mockup. */
export function sourceOfBuiltPage(id: string): string | undefined {
  return id.startsWith(BUILT_PAGE_PREFIX)
    ? id.slice(BUILT_PAGE_PREFIX.length)
    : undefined;
}

function isHeaderAction(value: unknown): value is PreviewHeaderAction {
  return (
    isRecord(value) &&
    isString(value.label) &&
    isOptionalString(value.icon) &&
    (value.color === undefined || isHeaderColor(value.color)) &&
    (value.variant === undefined || isHeaderVariant(value.variant))
  );
}

function isServedPage(
  value: Parameters<typeof isRecord>[0],
): value is ServedPage {
  return (
    isRecord(value) &&
    isRegisteredPage(value) &&
    isOptionalString(value.layout) &&
    "frame" in value &&
    isRecord(value.frame) &&
    Object.values(value.frame).every(isBoolean) &&
    "headerActions" in value &&
    Array.isArray(value.headerActions) &&
    value.headerActions.every(isHeaderAction)
  );
}

/** The answer of the route, or undefined when it is not one. */
export function parseBuiltPage(value: JsonValue): BuiltPageAnswer | undefined {
  if (!isRecord(value)) return undefined;
  const { kind, page, reason } = value;
  if (kind === "page" && isServedPage(page)) return { kind, page };
  return kind === "none" &&
    (reason === "not_served" || reason === "needs_record")
    ? { kind, reason }
    : undefined;
}

/**
 * The app's page `served` as the viewer draws it beside `page`, the mockup
 * page that copies or extends it: its real blocks, under its own title and
 * header buttons, in its own layout. `localize` reads its texts, which may be
 * i18n keys.
 */
export function builtPageState(
  served: ServedPage,
  page: MockupPageState,
  localize: (text: string) => string,
): MockupPageState {
  return {
    id: builtPageId(page.id),
    title: localize(served.title),
    place: page.place,
    menu: false,
    generated: true,
    links: [],
    ...(served.icon !== undefined && { icon: served.icon }),
    ...(served.description !== undefined && {
      description: localize(served.description),
    }),
    headerActions: served.headerActions.map((action) => ({
      ...action,
      label: localize(action.label),
    })),
    layout: {
      type: LAYOUT_OF.get(served.layout) ?? "default",
      options: served.frame,
    },
    options: {},
    tree: served.components.map((block) => liveNodeOf(block, served)),
    paths: {},
  };
}

/** The layout path the preview gives the block `key` of the app's page `built`, by the ids of the block and its parents. */
function builtBlockPath(
  built: Pick<MockupPageState, "tree">,
  key: string,
): string | undefined {
  const [root, ...children] = key.split("/");
  const at = built.tree.findIndex((node) => "id" in node && node.id === root);
  return at === -1
    ? undefined
    : [`${PREVIEW_ROOT_ID_PREFIX}${at}`, ...children].join(".");
}

function mockupBlockPath(
  page: Pick<MockupPageState, "paths">,
  pointer: string,
): string | undefined {
  return Object.entries(page.paths).find(([, at]) => at === pointer)?.[0];
}

/** A change of a page outlined on its image: its place in the page's list of changes, and its box in the page's own pixels. */
export interface BuildOutline {
  index: number;
  kind: BuildPlanChange["kind"];
  rect: PreviewRect;
}

/**
 * Where each block of `changes` sits on the image `drawn`: the image of the
 * mockup's page `page`, which holds those added and changed, or of the app's
 * page, which holds those changed and removed. A block the image does not
 * show, such as one in a closed tab, has no outline.
 */
export function buildOutlines(
  changes: readonly BuildPlanChange[],
  side: "before" | "after",
  page: Pick<MockupPageState, "tree" | "paths">,
  drawn: Pick<CapturedLayout, "blocks">,
): BuildOutline[] {
  const rects = new Map(drawn.blocks?.map(({ path, rect }) => [path, rect]));
  return changes.flatMap((change, index) => {
    if ("detail" in change) return [];
    const at = side === "before" ? change.key : change.pointer;
    if (at === undefined) return [];
    const path =
      side === "before" ? builtBlockPath(page, at) : mockupBlockPath(page, at);
    const rect = path === undefined ? undefined : rects.get(path);
    return rect ? [{ index, kind: change.kind, rect }] : [];
  });
}
