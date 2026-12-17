import { otherScheme } from "./mockupCaptures";
import type { SketchScheme } from "./sketch";

/** What a live frame draws a page as. */
export interface PageDrawing {
  /** The color scheme the page is drawn in. */
  scheme: SketchScheme;
  /** What the drawing is current for, as the page's capture is named by it. */
  key: string;
  /** The fingerprint of the design the page is drawn with: a frame draws the page again when it moves, since the stylesheet and the files it draws with moved. */
  design: string;
  /** Whether the drawing is for the capture of the scheme the dashboard is not in, which is never shown. */
  isBackground: boolean;
  /** Whether the page has no capture for `key` yet, nor a failed try. */
  wantsCapture: boolean;
  /** The only color mode the design system supports, which the page is drawn in whatever its own theme or the scheme; none when it supports both. */
  fixed: SketchScheme | undefined;
}

/** What a page's drawing is made from. */
interface PageDrawingSource {
  /** The scheme the dashboard is in. */
  scheme: SketchScheme;
  /** The key of the page in that scheme. */
  key: string | undefined;
  /** The fingerprint of the design the page is drawn with. */
  design: string;
  /** The key of the page in the other scheme, when it differs. */
  otherKey: string | undefined;
  /** Whether the page is drawn for the other scheme, hidden. */
  isBackground: boolean;
  /** Whether the page has no capture for `key`, nor a failed try. */
  needsCapture: boolean;
  /** The only color mode of the design system, when it supports one. */
  fixed: SketchScheme | undefined;
}

/** The drawing of a page: its own scheme's, which is shown, or the other's, which is not and always wanted. */
export function pageDrawing(source: PageDrawingSource): PageDrawing {
  if (source.isBackground) {
    return {
      key: source.otherKey ?? "",
      design: source.design,
      scheme: otherScheme(source.scheme),
      isBackground: true,
      wantsCapture: true,
      fixed: source.fixed,
    };
  }
  return {
    key: source.key ?? "",
    design: source.design,
    scheme: source.scheme,
    isBackground: false,
    wantsCapture: source.key !== undefined && source.needsCapture,
    fixed: source.fixed,
  };
}
