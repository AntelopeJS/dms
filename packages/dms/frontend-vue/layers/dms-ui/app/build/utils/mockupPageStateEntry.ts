import type { isObject } from "../../../../dms-core/app/utils/type-check";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { isPreviewTree, type PreviewNode } from "./blockPreview";
import { isPreviewHeader, type PreviewHeaderAction } from "./previewHeader";
import { isOptionalString, isRecord } from "./recordGuards";

/** The windows a page state opens over its page. */
const PAGE_STATE_WINDOWS = ["modal", "drawer", "popover", "panel"] as const;
type PageStateWindow = (typeof PAGE_STATE_WINDOWS)[number];

/** A named state of a page: what changes from the page, drawn in its place while it is picked. */
export interface MockupPageStateEntry {
  /** Its key in the spec page's `states`. */
  name: string;
  title: string;
  description?: string;
  /** The window it opens over the page, whose blocks end its tree. */
  window?: { type: PageStateWindow; title: string };
  tree: PreviewNode[];
  /** Spec JSON pointer of each node the spec holds, keyed by layout path: in the page, or in the change that added it. */
  paths: Record<string, string>;
  headerActions?: PreviewHeaderAction[];
  /** The route of the state's fixture batch, as the page's own `fixtures`. */
  fixtures?: string;
}

const WINDOW_NAMES: ReadonlySet<string> = new Set(PAGE_STATE_WINDOWS);

function isStateWindow(value: Parameters<typeof isObject>[0]): boolean {
  return (
    isRecord(value) &&
    isString(value.type) &&
    WINDOW_NAMES.has(value.type) &&
    isString(value.title)
  );
}

/** Whether `value` is a named state of a page, every field of it checked. */
export function isPageStateEntry(
  value: Parameters<typeof isObject>[0],
): value is MockupPageStateEntry {
  return (
    isRecord(value) &&
    isString(value.name) &&
    isString(value.title) &&
    isOptionalString(value.description) &&
    (value.window === undefined || isStateWindow(value.window)) &&
    Array.isArray(value.tree) &&
    isPreviewTree(value.tree) &&
    isRecord(value.paths) &&
    Object.values(value.paths).every((pointer) => isString(pointer)) &&
    isPreviewHeader({ title: value.title, actions: value.headerActions }) &&
    isOptionalString(value.fixtures)
  );
}
