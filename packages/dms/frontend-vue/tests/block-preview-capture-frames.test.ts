// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { capturePreviewFrame } from "../layers/dms-ui/app/entries/composables/block-preview/previewCapture";
import { defined } from "./helpers/defined";
import {
  drawn,
  frameWith,
  keepSvg,
  stubBrowser,
  stubFetch,
} from "./helpers/preview-capture";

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
