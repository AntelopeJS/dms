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
import {
  drawn,
  fetched,
  frameWith,
  keepSvg,
  stubBrowser,
  stubFetch,
} from "./helpers/preview-capture";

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

  it("draws a page whose markup holds a name XML refuses, such as the data:collapsed of a chart's legend, and keeps the prefixes the chart's own SVG declares (fails when one legend leaves the whole page without an image)", async () => {
    const frame = frameWith(`
      <div class="legend" title="Orders">Orders</div>
      <svg xmlns:data="ApexChartsNS"><g data:angle="0"></g></svg>`);
    const legend = defined(frame.querySelector(".legend"));
    legend.setAttribute("data:collapsed", "false");

    await capturePreviewFrame(frame, keepSvg);

    const [{ svg }] = drawn;
    const image = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(image.querySelector("parsererror")).toBeNull();
    expect(image.querySelector(".legend")?.getAttribute("title")).toBe(
      "Orders",
    );
    expect(svg).toContain('data:angle="0"');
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

describe("capturing a frame with a sidebar", () => {
  beforeEach(() => {
    stubFetch();
    stubBrowser();
    drawn.length = 0;
    document.head.innerHTML = "";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("waits while the sidebar's menu is still loading, and draws it once the menu has arrived (fails when a capture is taken before the menu is drawn)", async () => {
    const frame = frameWith(
      `<div data-dms-preview-block>Page</div><aside data-dms-persistent-sidebar aria-busy="true"></aside>`,
    );
    let isDone = false;

    const capture = capturePreviewFrame(frame, keepSvg).then((blob) => {
      isDone = true;
      return blob;
    });
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(isDone).toBe(false);

    const sidebar = defined(frame.querySelector("aside"));
    sidebar.removeAttribute("aria-busy");
    sidebar.textContent = "Live orders";
    await capture;

    expect(drawn[0]?.svg).toContain("Live orders");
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

describe("cancelling the wait for the blocks of a frame to be drawn", () => {
  beforeEach(stubBrowser);
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("rejects and stops looking at the page once its signal aborts while a block is still loading (fails when a wait with no cancel polls on until its own timeout)", async () => {
    const frame = frameWith(
      `<div data-dms-preview-block><div data-dms-block-state="loading">Wait</div></div>`,
    );
    const stop = new AbortController();
    const outcome = whenDrawn(frame, stop.signal).then(
      () => "resolved",
      (error: unknown) => (error === stop.signal.reason ? "aborted" : "failed"),
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    const look = vi.spyOn(document, "querySelector");

    stop.abort();

    expect(await outcome).toBe("aborted");
    look.mockClear();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(look).not.toHaveBeenCalled();
  });
});

describe("capturing a filled form", () => {
  beforeEach(() => {
    stubFetch();
    stubBrowser();
    drawn.length = 0;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("draws the text each textarea holds, which only its value property carries (fails when a prefilled long text is drawn empty)", async () => {
    const frame = frameWith("<textarea></textarea><textarea>old</textarea>");
    const [first, second] = frame.querySelectorAll("textarea");
    defined(first).value = "First programmer";
    defined(second).value = "";

    await capturePreviewFrame(frame, keepSvg);

    const image = new DOMParser().parseFromString(
      defined(drawn[0]).svg,
      "image/svg+xml",
    );
    expect(
      [...image.querySelectorAll("textarea")].map((area) => area.textContent),
    ).toEqual(["First programmer", ""]);
  });
});
