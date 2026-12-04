// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  capturePreviewFrame,
  whenDrawn,
} from "../layers/dms-ui/app/entries/composables/block-preview/previewCapture";
import {
  declares,
  loadedFontCss,
  type FontFaceLike,
  type FontFaceRuleLike,
} from "../layers/dms-ui/app/entries/composables/block-preview/previewCaptureAssets";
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

describe("the capture request", () => {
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

  it("waits for a block that mounts after the first look, before it says it is loading (fails when the capture draws the page half built)", async () => {
    const frame = frameWith(`<div>Header</div>`);

    const capture = capturePreviewFrame(frame, keepSvg);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const late = document.createElement("div");
    late.textContent = "Late table";
    frame.append(late);
    await capture;

    expect(drawn).toHaveLength(1);
    expect(drawn[0]?.svg).toContain("Late table");
  });

  it("waits while an element of the frame says it is busy, such as a skeleton or a block whose file is loading, and draws it once it is not (fails when the capture draws a page whose blocks have not mounted)", async () => {
    const frame = frameWith(
      `<div data-dms-preview-block><span hidden aria-busy="true"></span></div>`,
    );
    let isDone = false;

    const capture = capturePreviewFrame(frame, keepSvg).then((blob) => {
      isDone = true;
      return blob;
    });
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(isDone).toBe(false);

    defined(frame.querySelector("[aria-busy]")).replaceWith("Chart");
    await capture;

    expect(drawn).toHaveLength(1);
    expect(drawn[0]?.svg).toContain("Chart");
    expect(drawn[0]?.svg).not.toContain("aria-busy");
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

/** Starts a test from a document with a head and a body of its own, and the browser a capture reads. */
function resetDocument(): void {
  stubFetch();
  stubBrowser();
  drawn.length = 0;
  document.head.innerHTML = "";
}

/** Gives the document and the globals back as the test found them. */
function restoreDocument(): void {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
}

/** Has `<body>` come to 24px and the 100px element that probes it come to `probe`, as a browser computes them. */
function computeLineHeights(probe: () => string): void {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = real(element, pseudo);
    const isProbe =
      element instanceof HTMLElement && element.style.fontSize === "100px";
    if (element === document.body || isProbe) {
      Object.defineProperty(style, "lineHeight", {
        value: isProbe ? probe() : "24px",
      });
    }
    return style;
  });
}

describe("the line height a capture gives its frame", () => {
  beforeEach(resetDocument);
  afterEach(restoreDocument);

  it("is the number `<body>` declares, so an element of another font size keeps the live page's line height (fails when the frame inherits the 24px a unitless 1.5 came to for `<body>`)", async () => {
    computeLineHeights(() => "150px");
    const frame = frameWith(`<p>Revenue</p>`);

    await capturePreviewFrame(frame, keepSvg);

    expect(drawn[0]?.svg).toContain("line-height:1.5");
    expect(document.body.querySelector("span")).toBeNull();
  });

  it("is the length `<body>` declares when it declares one, which every element inherits as it is (fails when a fixed line height is turned into a multiple of the font size)", async () => {
    computeLineHeights(() => "24px");
    const frame = frameWith(`<p>Revenue</p>`);

    await capturePreviewFrame(frame, keepSvg);

    expect(drawn[0]?.svg).toContain("line-height:24px");
  });
});

/** The SVG a sketch's iframe is drawn as in a captured `svg`: its `<img>`'s data URL, read back. */
function nestedImageOf(svg: string, className: string): string | undefined {
  const tag = new RegExp(`<img class="${className}"[^>]*>`).exec(svg)?.[0];
  const url = /src="data:image\/svg\+xml;charset=utf-8,([^"]+)"/.exec(
    tag ?? "",
  )?.[1];
  return url === undefined ? undefined : decodeURIComponent(url);
}

/** Gives each iframe of `frame` the box it has in a browser, which jsdom never lays out. */
function laidOut(frame: HTMLElement, box = new DOMRect(0, 0, 1280, 90)): void {
  for (const iframe of frame.querySelectorAll("iframe")) {
    vi.spyOn(iframe, "getBoundingClientRect").mockReturnValue(box);
  }
}

describe("capturing the document of an iframe", () => {
  beforeEach(resetDocument);
  afterEach(restoreDocument);

  const SKETCH = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><base href="about:srcdoc"><style>.promo{color:rebeccapurple}</style></head><body><p class="promo">Black Friday</p><script>alert(1)</script></body></html>`;

  it("draws a sketch's iframe as an image of its own document, which keeps its style sheet apart from the page's, with the frame's size and look (fails when the sketch is an empty box, or its styles run into the page's)", async () => {
    const frame = frameWith(
      `<iframe class="sketch" style="height:90px" sandbox="" srcdoc="${SKETCH.replaceAll('"', "&quot;")}"></iframe>`,
    );
    laidOut(frame);

    await capturePreviewFrame(frame, keepSvg);

    const [{ svg }] = drawn;
    expect(svg).not.toContain("<iframe");
    expect(svg).toMatch(/<img class="sketch" style="height:90px" src="data:/);
    const sketch = defined(nestedImageOf(defined(svg), "sketch"));
    expect(sketch).toContain('width="1280" height="90"');
    expect(sketch).toContain("<p");
    expect(sketch).toContain("Black Friday");
    expect(sketch).toContain(".promo{color:rebeccapurple}");
    expect(sketch).toContain("min-height:90px");
    expect(sketch).not.toContain("<script");
    expect(sketch).not.toContain("<base");
    expect(sketch).not.toContain("Content-Security-Policy");
    expect(/<style>([\s\S]*?)<\/style>/.exec(svg)?.[1]).not.toContain(
      "rebeccapurple",
    );
  });

  it("draws the document a same-origin iframe loaded when it has no srcdoc, as the page may read it (fails when only srcdoc frames are drawn)", async () => {
    const frame = frameWith(`<iframe class="embed"></iframe>`);
    laidOut(frame);
    const iframe = defined(frame.querySelector("iframe"));
    defined(iframe.contentDocument).body.innerHTML =
      `<h1 class="title">Loaded in place</h1>`;

    await capturePreviewFrame(frame, keepSvg);

    const embed = defined(nestedImageOf(defined(drawn[0]?.svg), "embed"));
    expect(embed).toContain("Loaded in place");
  });

  it("draws an empty box of the iframe's size where its document cannot be read, or the iframe has no size, or it is invisible (fails when an unreadable iframe is dropped, or a hidden measuring twin is drawn twice)", async () => {
    const frame = frameWith(`
      <iframe class="opaque" style="height:90px"></iframe>
      <iframe class="flat" style="height:50px" srcdoc="<p>x</p>"></iframe>
      <iframe class="twin" style="height:70px;opacity:0" srcdoc="<p>x</p>"></iframe>`);
    laidOut(frame);
    const [opaque, flat] = frame.querySelectorAll("iframe");
    Object.defineProperty(defined(opaque), "contentDocument", { value: null });
    vi.spyOn(defined(flat), "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 1280, 0),
    );

    await capturePreviewFrame(frame, keepSvg);

    const [{ svg }] = drawn;
    expect(svg).toContain('<div class="opaque" style="height:90px"');
    expect(svg).toContain('<div class="flat" style="height:50px"');
    expect(svg).toContain('<div class="twin" style="height:70px;opacity:0"');
    expect(svg).not.toContain("<img");
    expect(svg).not.toContain("<iframe");
  });
});

describe("when the blocks of a frame are drawn", () => {
  beforeEach(stubBrowser);

  function pageWith(...blocks: string[]): HTMLElement {
    const frame = frameWith(
      blocks
        .map((block) => `<div data-dms-preview-block>${block}</div>`)
        .join(""),
    );
    for (const wrapper of frame.querySelectorAll("[data-dms-preview-block]")) {
      vi.spyOn(wrapper, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, 0, 1440, wrapper.childElementCount > 0 ? 100 : 0),
      );
    }
    return frame;
  }
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("resolves while the markup keeps changing once every block has its data, so a count-up does not hold the page back (fails when it waits for the markup to keep still)", async () => {
    const frame = pageWith(`<div data-dms-block-state="ok"><b>0</b></div>`);
    const counter = defined(frame.querySelector("b"));
    let count = 0;
    const tick = setInterval(() => {
      count += 1;
      counter.textContent = String(count);
    }, 5);
    const startedAt = Date.now();

    try {
      await whenDrawn(frame);
    } finally {
      clearInterval(tick);
    }

    expect(Date.now() - startedAt).toBeLessThan(250);
  });

  it("waits while a block is loading, and resolves once it answered (fails when a block still loading is called drawn)", async () => {
    const frame = pageWith(
      `<div data-dms-block-state="ok">KPI</div>`,
      `<div data-dms-block-state="loading">Wait</div>`,
    );
    let isDone = false;

    const drawn = whenDrawn(frame).then(() => {
      isDone = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(isDone).toBe(false);

    defined(
      frame.querySelector('[data-dms-block-state="loading"]'),
    ).setAttribute("data-dms-block-state", "ok");
    await drawn;

    expect(isDone).toBe(true);
  });

  it("waits while a block of the page has drawn nothing or a skeleton shows, and resolves once they are gone (fails when a page whose blocks have not mounted is called drawn)", async () => {
    const frame = pageWith("", `<i class="animate-pulse"></i>`);
    let isDone = false;

    const drawn = whenDrawn(frame).then(() => {
      isDone = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(isDone).toBe(false);

    const [empty, skeleton] = frame.querySelectorAll(
      "[data-dms-preview-block]",
    );
    defined(empty).innerHTML = `<div data-dms-block-state="ok">KPI</div>`;
    defined(skeleton).innerHTML = `<div data-dms-block-state="ok">Chart</div>`;
    await drawn;

    expect(isDone).toBe(true);
  });

  it("waits while the page has no block at all, as before its tree is resolved (fails when an empty frame is called drawn)", async () => {
    const frame = frameWith("");
    let isDone = false;

    const drawn = whenDrawn(frame).then(() => {
      isDone = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(isDone).toBe(false);

    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-dms-preview-block", "");
    wrapper.innerHTML = `<div data-dms-block-state="ok">KPI</div>`;
    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 1440, 100),
    );
    frame.append(wrapper);
    await drawn;

    expect(isDone).toBe(true);
  });

  it("resolves for a block that draws nothing once the grace is over, so a hidden block does not hold the page back (fails when an empty block holds it until the parent gives up)", async () => {
    const frame = pageWith("");
    const startedAt = Date.now();

    await whenDrawn(frame);

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(350);
    expect(Date.now() - startedAt).toBeLessThan(1500);
  });

  it("waits while a font is loading (fails when the fonts are not waited for)", async () => {
    const frame = pageWith(`<div data-dms-block-state="ok">KPI</div>`);
    let release = () => {};
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: {
        ready: new Promise<void>((resolve) => {
          release = resolve;
        }),
        status: "loading",
      },
    });
    let isDone = false;

    const drawn = whenDrawn(frame).then(() => {
      isDone = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(isDone).toBe(false);

    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: Promise.resolve(), status: "loaded" },
    });
    release();
    await drawn;

    expect(isDone).toBe(true);
  });
});
