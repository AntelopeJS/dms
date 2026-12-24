import { isPreviewPath } from "#dms-core/app/entries/utils/previewFrame";
import geistVariable from "../assets/fonts/Geist-Variable.woff2";

const FONT_TYPE = "font/woff2";
const FALLBACK_STYLE_ID = "dms-geist-fallback";

/** A system font drawn at the width and line height of the font it stands in for, in percent of its own. */
interface FallbackFace {
  /** The weights of the text it draws. */
  weight: string;
  /** The names the system may install it under, the first found is drawn. */
  local: readonly string[];
  sizeAdjust: number;
  ascent: number;
  descent: number;
}

/**
 * The fonts that stand in for Geist until its file lands: Arial on Windows,
 * macOS and iOS, or Liberation Sans, of the same widths, on Linux; Roboto on
 * Android; DejaVu Sans on a bare Linux. Geist widens as it gets bolder and
 * these fonts by other steps, so each weight has its own face: `sizeAdjust`
 * is the width of English and French interface text in Geist over its width in
 * the font, and the other two are Geist's own metrics divided by it.
 */
const GEIST_FACES: readonly FallbackFace[] = [
  {
    weight: "400",
    local: ["DejaVu Sans"],
    sizeAdjust: 90.33,
    ascent: 111.26,
    descent: 32.66,
  },
  {
    weight: "500",
    local: ["DejaVu Sans"],
    sizeAdjust: 92.56,
    ascent: 108.58,
    descent: 31.87,
  },
  {
    weight: "600 900",
    local: ["DejaVu Sans Bold", "DejaVuSans-Bold"],
    sizeAdjust: 83.88,
    ascent: 119.81,
    descent: 35.17,
  },
  {
    weight: "400",
    local: ["Roboto", "Roboto-Regular"],
    sizeAdjust: 102.83,
    ascent: 97.73,
    descent: 28.69,
  },
  {
    weight: "500",
    local: ["Roboto Medium", "Roboto-Medium"],
    sizeAdjust: 104.46,
    ascent: 96.21,
    descent: 28.24,
  },
  {
    weight: "600 900",
    local: ["Roboto Bold", "Roboto-Bold"],
    sizeAdjust: 106.57,
    ascent: 94.3,
    descent: 27.68,
  },
  {
    weight: "400",
    local: ["Arial", "Liberation Sans"],
    sizeAdjust: 102.31,
    ascent: 98.23,
    descent: 28.83,
  },
  {
    weight: "500",
    local: ["Arial", "Liberation Sans"],
    sizeAdjust: 104.83,
    ascent: 95.87,
    descent: 28.14,
  },
  {
    weight: "600 900",
    local: ["Arial Bold", "Arial-BoldMT", "Liberation Sans Bold"],
    sizeAdjust: 99.79,
    ascent: 100.71,
    descent: 29.56,
  },
];

/**
 * The fonts that stand in for Geist Mono: Droid Sans Mono on Android,
 * Liberation Mono on Linux or Courier New, of the same widths; Menlo on macOS
 * and iOS or DejaVu Sans Mono, of the same widths, on Linux; Consolas on
 * Windows. A Mac has Courier New too, so Menlo's face comes after it.
 * Every character and weight of these fonts has one width, so one face draws
 * them all: `sizeAdjust` is Geist Mono's 0.6 em over that width. A bold text
 * is the regular font thickened by the browser, at the same width.
 */
const GEIST_MONO_FACES: readonly FallbackFace[] = [
  {
    weight: "400",
    local: [
      "Liberation Mono",
      "Droid Sans Mono",
      "DroidSansMono",
      "Courier New",
      "CourierNewPSMT",
    ],
    sizeAdjust: 99.98,
    ascent: 100.52,
    descent: 29.5,
  },
  {
    weight: "400",
    local: ["DejaVu Sans Mono", "Menlo Regular", "Menlo-Regular"],
    sizeAdjust: 99.66,
    ascent: 100.84,
    descent: 29.6,
  },
  {
    weight: "400",
    local: ["Consolas"],
    sizeAdjust: 109.13,
    ascent: 92.09,
    descent: 27.03,
  },
];

/**
 * Latin letters and punctuation, all of which Geist and Geist Mono have. A
 * character they lack (⌘, Greek…) never waits for them, so the next font of
 * the stack draws it, at its own size.
 */
const FALLBACK_RANGE =
  "U+20-7E,U+A0-AC,U+AE-113,U+116-12B,U+12E-131,U+134-137,U+139-13E,U+141-148,U+14A-14D,U+150-17E,U+2013-2014,U+2018-201A,U+201C-201E,U+2020-2022,U+2026,U+20AC,U+2122";

/**
 * The rules of a family the DMS default's font stacks name right after the
 * font it stands in for. They share one name, and for each weight the last
 * whose font is installed is drawn.
 */
function fallbackRules(family: string, faces: readonly FallbackFace[]): string {
  return faces
    .map(
      ({ weight, local, sizeAdjust, ascent, descent }) =>
        `@font-face{font-family:"${family}";font-weight:${weight};src:${local.map((name) => `local("${name}")`).join(",")};size-adjust:${sizeAdjust}%;ascent-override:${ascent}%;descent-override:${descent}%;line-gap-override:0%;unicode-range:${FALLBACK_RANGE}}`,
    )
    .join("");
}

/** Empty in the browser's build, which leaves the faces out of the entry every page loads. */
const FALLBACK_CSS = import.meta.env.SSR
  ? fallbackRules("Geist Fallback", GEIST_FACES) +
    fallbackRules("Geist Mono Fallback", GEIST_MONO_FACES)
  : "";

/**
 * Server only: both only matter until the first paint has its font. A
 * `/dms-preview` frame sets its text in its design system's own font, so
 * neither would be used there.
 */
export default defineDmsPlugin(() => {
  if (!import.meta.env.SSR || isPreviewPath(useDmsRoute().path)) return;
  useHead({
    link: [
      {
        rel: "preload",
        as: "font",
        type: FONT_TYPE,
        href: geistVariable,
        crossorigin: "anonymous",
      },
    ],
    style: [{ id: FALLBACK_STYLE_ID, innerHTML: FALLBACK_CSS }],
  });
});
