import { otherScheme } from "./mockupCaptures";
import type { SketchScheme } from "./sketch";

/** What a live frame draws a page as. */
export interface PageDrawing {
  /** The color scheme the page is drawn in. */
  scheme: SketchScheme;
  /** What the drawing is current for, as the page's capture is named by it. */
  key: string;
  /** Whether the drawing is for the capture of the scheme the dashboard is not in, which is never shown. */
  isBackground: boolean;
  /** Whether the page has no capture for `key` yet, nor a failed try. */
  wantsCapture: boolean;
}

/** What a page's drawing is made from. */
interface PageDrawingSource {
  /** The scheme the dashboard is in. */
  scheme: SketchScheme;
  /** The key of the page in that scheme. */
  key: string | undefined;
  /** The key of the page in the other scheme, when it differs. */
  otherKey: string | undefined;
  /** Whether the page is drawn for the other scheme, hidden. */
  isBackground: boolean;
  /** Whether the page has no capture for `key`, nor a failed try. */
  needsCapture: boolean;
}

/** The drawing of a page: its own scheme's, which is shown, or the other's, which is not and always wanted. */
export function pageDrawing(source: PageDrawingSource): PageDrawing {
  if (source.isBackground) {
    return {
      key: source.otherKey ?? "",
      scheme: otherScheme(source.scheme),
      isBackground: true,
      wantsCapture: true,
    };
  }
  return {
    key: source.key ?? "",
    scheme: source.scheme,
    isBackground: false,
    wantsCapture: source.key !== undefined && source.needsCapture,
  };
}
