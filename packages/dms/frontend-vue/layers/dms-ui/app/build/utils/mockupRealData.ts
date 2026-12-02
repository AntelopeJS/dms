import type { PreviewChildNode, PreviewNode } from "./blockPreview";
import type { MockupDataMode, MockupPageState } from "./mockup";
import {
  FIXTURES_ONLY_QUERY,
  FIXTURES_ONLY_VALUE,
  LIVE_QUERY,
  MOCKUP_PAGE_FRAME_QUERY,
  MOCKUP_PAGE_FRAME_VALUE,
} from "./previewFixturesOnly";

const PREVIEW_PATH = "/dms-preview";

/**
 * Whether `page` is drawn on its live routes. A page with a live tree reads
 * them when the developer chose Real data, and when no choice was made if the
 * page was converted from a live page; any other page reads its fixtures.
 */
export function readsRealData(
  page: Pick<MockupPageState, "realTree" | "livePage"> | undefined,
  choice: MockupDataMode | undefined,
): boolean {
  if (page?.realTree === undefined) return false;
  return choice ? choice === "real" : page.livePage !== undefined;
}

/** Where a mockup page is drawn: the page view's frame, or a frame of the Overview. */
export type MockupFrameRole = "page" | "overview";

function collectLiveApis(
  nodes: readonly PreviewChildNode[] | undefined,
  into: Set<string>,
): void {
  for (const node of nodes ?? []) {
    if (node.live) into.add(node.live.api);
    collectLiveApis(node.children, into);
  }
}

/**
 * The API paths of the registered pages whose real blocks `pages` draw, each
 * once, in order: what a fixtures-only frame admits connections to. Taken over
 * the pages the frame may be handed, not the one on screen, so the frame's
 * document is the same from page to page and reloads only when this set
 * changes.
 */
export function liveApisOf(
  pages: readonly Pick<MockupPageState, "tree" | "realTree">[],
): string[] {
  const apis = new Set<string>();
  for (const page of pages) {
    collectLiveApis(page.tree, apis);
    collectLiveApis(page.realTree, apis);
  }
  return [...apis].sort();
}

/**
 * The preview document for a page: one that refuses every live route unless
 * `realData`, marked as the page view's frame when `role` is `page`. On
 * fixtures, `liveApis` are the pages whose real blocks it may call.
 */
export function mockupPreviewPath(
  realData: boolean,
  role: MockupFrameRole,
  liveApis: readonly string[] = [],
): string {
  const query = new URLSearchParams();
  if (!realData) {
    query.set(FIXTURES_ONLY_QUERY, FIXTURES_ONLY_VALUE);
    for (const api of liveApis) query.append(LIVE_QUERY, api);
  }
  if (role === "page")
    query.set(MOCKUP_PAGE_FRAME_QUERY, MOCKUP_PAGE_FRAME_VALUE);
  const search = query.toString();
  return search ? `${PREVIEW_PATH}?${search}` : PREVIEW_PATH;
}

/** The tree of `page` for the frame `mockupPreviewPath(realData)` opens. */
export function mockupDataTree(
  page: Pick<MockupPageState, "tree" | "realTree">,
  realData: boolean,
): PreviewNode[] {
  return realData && page.realTree ? page.realTree : page.tree;
}
