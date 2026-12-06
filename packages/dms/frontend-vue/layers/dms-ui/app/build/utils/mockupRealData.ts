import {
  FIXTURES_ONLY_QUERY,
  FIXTURES_ONLY_VALUE,
  MOCKUP_OVERVIEW_FRAME_VALUE,
  MOCKUP_PAGE_FRAME_QUERY,
  MOCKUP_PAGE_FRAME_VALUE,
} from "./previewFixturesOnly";

const PREVIEW_PATH = "/dms-preview";

/** Where a mockup page is drawn: the page view's frame, or a frame of the Overview. */
export type MockupFrameRole = "page" | "overview";

/**
 * The preview document for a page: one that loads no live resource unless
 * `realData`, marked as a frame of the viewer, the page view's or the
 * Overview's, by `role`. Its document is the same whatever page it draws, so
 * it reloads only when the data mode changes.
 */
export function mockupPreviewPath(
  realData: boolean,
  role: MockupFrameRole,
): string {
  const query = new URLSearchParams();
  if (!realData) query.set(FIXTURES_ONLY_QUERY, FIXTURES_ONLY_VALUE);
  query.set(
    MOCKUP_PAGE_FRAME_QUERY,
    role === "page" ? MOCKUP_PAGE_FRAME_VALUE : MOCKUP_OVERVIEW_FRAME_VALUE,
  );
  return `${PREVIEW_PATH}?${query.toString()}`;
}
