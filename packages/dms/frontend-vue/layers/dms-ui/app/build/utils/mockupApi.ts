import type { SketchScheme } from "./sketch";

export type MockupWidth = "desktop" | "mobile";

export const MOCKUP_WIDTH_OPTIONS: readonly MockupWidth[] = [
  "desktop",
  "mobile",
];

/** The frame width, in CSS pixels, of each {@link MockupWidth}. */
export const MOCKUP_WIDTHS: Record<MockupWidth, number> = {
  desktop: 1280,
  mobile: 390,
};

export const MOCKUP_LIST_ENDPOINT = "/api/mockup";

/** The path under a mockup's endpoint of the stored images of its first page, one per color scheme: `?scheme=` picks the image on a `GET`, a `PUT` or a `DELETE`. */
export const MOCKUP_CAPTURE_SUFFIX = "/capture";

/** The path under a mockup's endpoint of the images the Overview captured of its pages: all of them on a `GET`, `/<page>` on a `PUT`. */
export const MOCKUP_PAGE_CAPTURES_SUFFIX = "/captures";

/** Event of the state stream carrying a {@link MockupState}. */
export const MOCKUP_STATE_EVENT = "state";

/** Event of the state stream carrying the patch from the state the stream sent last to the state now. */
export const MOCKUP_PATCH_EVENT = "patch";

/** Event of the state stream carrying `{ annotations }`. */
export const MOCKUP_ANNOTATIONS_EVENT = "annotations";

/** The path of a mockup's API, `suffix` included (`/events`, `/annotations/<id>`). */
export function mockupEndpoint(name: string, suffix = ""): string {
  return `${MOCKUP_LIST_ENDPOINT}/${encodeURIComponent(name)}${suffix}`;
}

/**
 * The URL of the stored image of a mockup's first page in `scheme`.
 * `capturedAt` makes it a new URL each time the image is written, so a browser
 * that kept the old one asks again. `baseURL` is the API's own, which the
 * session cookie authenticates an image request on.
 */
export function mockupCaptureUrl(
  baseURL: string | undefined,
  name: string,
  scheme: SketchScheme,
  capturedAt: string,
): string {
  const origin = baseURL?.replace(/\/+$/, "") ?? "";
  return `${origin}${mockupEndpoint(name, MOCKUP_CAPTURE_SUFFIX)}?scheme=${scheme}&v=${encodeURIComponent(capturedAt)}`;
}

export function isMockupWidth(value: string | undefined): value is MockupWidth {
  return value !== undefined && Object.hasOwn(MOCKUP_WIDTHS, value);
}
