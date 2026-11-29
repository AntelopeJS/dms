// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parsePreviewMessage,
  parsePreviewOutboundMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { capturePreviewFrame } from "../layers/dms-ui/app/build/composables/block-preview/previewCapture";
import {
  declares,
  loadedFontCss,
  type FontFaceLike,
  type FontFaceRuleLike,
} from "../layers/dms-ui/app/build/composables/block-preview/previewCaptureAssets";
import { defined } from "./helpers/defined";

interface DrawnSvg {
  svg: string;
  width: number;
  height: number;
}

const drawn: DrawnSvg[] = [];

/** Stands in for the browser's drawing, which jsdom cannot do: it keeps the SVG the capture handed it. */
async function keepSvg(svg: string, width: number, height: number) {
  drawn.push({ svg, width, height });
  return new Blob([svg], { type: "image/webp" });
}

describe("the capture messages", () => {
  it("parses a capture request with an integer id and nothing else (fails when any capture message is taken for a request)", () => {
    expect(
      parsePreviewMessage({ channel: PREVIEW_CHANNEL, type: "capture", id: 3 }),
    ).toEqual({ channel: PREVIEW_CHANNEL, type: "capture", id: 3 });
    for (const id of [1.5, "3", undefined, null]) {
      expect(
        parsePreviewMessage({ channel: PREVIEW_CHANNEL, type: "capture", id }),
      ).toBeUndefined();
    }
  });

  it("parses an answer holding an image Blob, and one holding why the frame could not be drawn (fails when a string or a JSON object stands for the image)", () => {
    const blob = new Blob(["webp"], { type: "image/webp" });
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "capture",
        id: 2,
        image: blob,
      }),
    ).toEqual({
      channel: PREVIEW_CHANNEL,
      type: "capture",
      id: 2,
      image: blob,
    });
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "capture",
        id: 2,
        error: "The page is still loading",
      }),
    ).toEqual({
      channel: PREVIEW_CHANNEL,
      type: "capture",
      id: 2,
      error: "The page is still loading",
    });
    for (const fake of ["data:image/webp;base64,AAAA", { size: 4 }, null]) {
      expect(
        parsePreviewOutboundMessage({
          channel: PREVIEW_CHANNEL,
          type: "capture",
          id: 2,
          image: fake,
        }),
      ).toBeUndefined();
    }
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "capture",
        id: 2,
        image: new Blob(["<html>"], { type: "text/html" }),
      }),
    ).toBeUndefined();
  });
});

interface Descriptors {
  family: string;
  style?: string;
  weight?: string;
  range?: string;
}

/** A `@font-face` rule as a browser reads it, its file named after its family. */
function fontRule(rule: Descriptors): FontFaceRuleLike {
  const descriptors = new Map([
    ["font-family", rule.family],
    ["font-style", rule.style ?? ""],
    ["font-weight", rule.weight ?? ""],
    ["unicode-range", rule.range ?? ""],
    ["src", `url("/_fonts/${rule.family}.woff2") format("woff2")`],
  ]);
  return {
    style: { getPropertyValue: (name) => descriptors.get(name) ?? "" },
    parentStyleSheet: { href: null },
  };
}

function face(loaded: Partial<FontFaceLike> = {}): FontFaceLike {
  return {
    family: "Geist",
    style: "normal",
    weight: "400",
    unicodeRange: "U+0-10FFFF",
    status: "loaded",
    ...loaded,
  };
}

const fetched: string[] = [];

function stubFetch(): void {
  fetched.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    return {
      ok: true,
      blob: async () =>
        new Blob([url], {
          type: url.includes(".png") ? "image/png" : "font/woff2",
        }),
    };
  });
}

describe("the fonts a capture carries", () => {
  beforeEach(stubFetch);
  afterEach(() => vi.unstubAllGlobals());

  it("matches a face to the rule of its style, weight and unicode range, so an italic never draws from the roman file (fails when faces are matched on family alone)", () => {
    const roman = fontRule({ family: '"Geist"', weight: "100 900" });
    const italic = fontRule({
      family: '"Geist"',
      style: "italic",
      weight: "100 900",
    });
    const latin = fontRule({
      family: "Inter",
      weight: "400",
      range: "U+0000-00FF, U+0131",
    });
    const variable = { weight: "100 900" };

    expect(declares(roman, face(variable))).toBe(true);
    expect(declares(roman, face({ ...variable, style: "italic" }))).toBe(false);
    expect(declares(italic, face({ ...variable, style: "italic" }))).toBe(true);
    expect(declares(italic, face(variable))).toBe(false);
    const inter = { family: "Inter", unicodeRange: "U+0-FF, U+131" };
    expect(declares(latin, face(inter))).toBe(true);
    expect(declares(latin, face({ ...inter, unicodeRange: "U+100-24F" }))).toBe(
      false,
    );
  });

  it("writes each loaded face again with its file as a data URL, and no face that has not loaded or has no rule (fails when an unused font is carried or a file is left as a request)", async () => {
    const rules = [
      fontRule({ family: "Geist", weight: "400" }),
      fontRule({ family: "Mono", weight: "400" }),
    ];

    const css = await loadedFontCss(
      [
        face({ family: "Geist" }),
        face({ family: "Mono", status: "unloaded" }),
        face({ family: "Orphan" }),
      ],
      rules,
    );

    expect(css).toMatch(
      /^@font-face\{font-family:"Geist";font-style:normal;font-weight:400;src:url\(data:font\/woff2;base64,[A-Za-z0-9+/=]+\)\}$/,
    );
    expect(fetched).toHaveLength(1);
    expect(fetched[0]).toMatch(/\/_fonts\/Geist\.woff2$/);
  });

  it("reads each file once per document (fails when every capture fetches the fonts again)", async () => {
    const rules = [fontRule({ family: "Cached", weight: "400" })];

    await loadedFontCss([face({ family: "Cached" })], rules);
    await loadedFontCss([face({ family: "Cached" })], rules);

    expect(fetched).toHaveLength(1);
  });
});

/** Gives jsdom what a browser has and a capture reads. */
function stubBrowser(): void {
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: {
      ready: Promise.resolve(),
      status: "loaded",
      [Symbol.iterator]: () => [][Symbol.iterator](),
    },
  });
  Object.defineProperty(document, "adoptedStyleSheets", {
    configurable: true,
    value: [],
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    "data:image/png;base64,CANVAS",
  );
}

/** A frame of `markup`, 1440 by 800 as its page is drawn in the Overview. */
function frameWith(markup: string): HTMLElement {
  document.body.innerHTML = `<div data-dms-preview-frame>${markup}</div>`;
  const frame = defined(
    document.querySelector<HTMLElement>("[data-dms-preview-frame]"),
  );
  vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1440, 800),
  );
  return frame;
}

describe("capturing a frame", () => {
  beforeEach(() => {
    stubFetch();
    stubBrowser();
    drawn.length = 0;
    document.head.innerHTML = "";
    document.documentElement.className = "dark";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("draws the frame as an SVG holding its pictures as data URLs, its canvases as images, its icons as a sprite and its sketches as boxes (fails when the image would load something an SVG image cannot)", async () => {
    const style = document.createElement("style");
    style.textContent = `.card { color: red; } .tip::after { content: "a & <b>"; }`;
    document.head.append(style);
    const icon = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "symbol",
    );
    icon.id = "i-close";
    icon.innerHTML = `<path d="M0 0L9 9"/>`;
    document.body.append(icon);
    const frame = frameWith(`
      <p class="card">Revenue</p>
      <img src="/images/logo.png" alt="Logo">
      <canvas width="40" height="20"></canvas>
      <svg><use href="#i-close"></use></svg>
      <iframe class="sketch" style="height:90px" srcdoc="<p>sketch</p>"></iframe>
      <script>alert(1)</script>`);
    document.body.append(icon);

    const result = await capturePreviewFrame(frame, keepSvg);

    expect(result.type).toBe("image/webp");
    const [{ svg, width, height }] = drawn;
    expect({ width, height }).toEqual({ width: 1440, height: 800 });
    expect(svg).toContain('width="1440" height="800"');
    expect(svg).toMatch(/<img src="data:image\/png;base64,[^"]+" alt="Logo"/);
    expect(svg).toContain("data:image/png;base64,CANVAS");
    expect(svg).not.toContain("<canvas");
    expect(svg).toMatch(/display:none[^>]*><symbol[^>]* id="i-close"/);
    expect(svg).toContain('<div class="sketch" style="height:90px"');
    expect(svg).not.toContain("<iframe");
    expect(svg).not.toContain("<script");
    expect(svg).toContain(".card {");
    expect(svg).toContain("a &amp; &lt;b>");
    expect(svg).toContain('class="dark"');
  });

  it("waits while a data block is loading, and draws it once it has answered (fails when the capture draws the loading state)", async () => {
    const frame = frameWith(`<div data-dms-block-state="loading">Wait</div>`);
    let isDone = false;

    const capture = capturePreviewFrame(frame, keepSvg).then((blob) => {
      isDone = true;
      return blob;
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(isDone).toBe(false);

    defined(frame.querySelector("[data-dms-block-state]")).setAttribute(
      "data-dms-block-state",
      "ok",
    );
    await capture;

    expect(drawn).toHaveLength(1);
    expect(drawn[0]?.svg).toContain('data-dms-block-state="ok"');
  });

  it("rejects when the frame has no size (fails when an empty frame is drawn as a blank image)", async () => {
    const frame = frameWith("");
    vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 0, 0),
    );

    await expect(capturePreviewFrame(frame, keepSvg)).rejects.toThrow(
      "no size",
    );
    expect(drawn).toHaveLength(0);
  });
});
