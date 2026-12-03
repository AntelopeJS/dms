// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref, type App } from "vue";
import {
  collectPreviewIssues,
  resolvePreviewTree,
  type PreviewBlockTypes,
  type PreviewSketch,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import vocabulary from "./fixtures/dms-design-public";
import {
  buildSketchDocument,
  onDesignApplied,
  SKETCH_CSP,
  SKETCH_LINK_RELAY,
  sketchTokensCss,
} from "../layers/dms-ui/app/entries/utils/sketch";
import { previewSketchesFramed } from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import BlockPreviewSketch from "../layers/dms-ui/app/entries/components/block-preview/BlockPreviewSketch";

const BLOCK_TYPES: PreviewBlockTypes = {
  Card: { componentName: "dms-card-block", slots: ["actions", "footer"] },
};

describe("sketch nodes", () => {
  it("resolves a sketch node to a sketch, not an unknown block", () => {
    const [node] = resolvePreviewTree(
      { type: "sketch", options: { html: "<p>Hi</p>", css: "p{color:red}" } },
      BLOCK_TYPES,
    );
    expect(node.issue).toBeUndefined();
    expect(node.sketch).toEqual({
      html: "<p>Hi</p>",
      css: "p{color:red}",
      height: 320,
    });
    expect(node.componentName).toBeUndefined();
  });

  it("keeps the caption and clamps the height to the sketch bounds", () => {
    const heights = [10, 5000, 410.4, "tall"].map(
      (height) =>
        resolvePreviewTree(
          {
            type: "sketch",
            options: { html: "", caption: "x".repeat(300), height },
          },
          BLOCK_TYPES,
        )[0].sketch,
    );
    expect(heights.map((sketch) => sketch?.height)).toEqual([
      80, 3000, 410, 320,
    ]);
    expect(heights[0]?.caption).toHaveLength(200);
  });

  it.each([
    ["no options", undefined],
    ["no html", { css: "p{}" }],
    ["a html that is not a string", { html: 3 }],
  ])("refuses a sketch with %s and says why", (_label, options) => {
    const nodes = resolvePreviewTree(
      { type: "sketch", ...(options && { options }) },
      BLOCK_TYPES,
    );
    expect(nodes[0].sketch).toBeUndefined();
    expect(collectPreviewIssues(nodes)).toEqual([
      { key: "invalid_sketch", name: "sketch" },
    ]);
  });

  it("keeps the slot and span of a sketch placed in a container", () => {
    const [card] = resolvePreviewTree(
      {
        type: "Card",
        children: [
          {
            id: "mock",
            type: "sketch",
            slot: "footer",
            colSpan: 2,
            options: { html: "<b>x</b>" },
          },
        ],
      },
      BLOCK_TYPES,
    );
    expect(card.children[0]).toMatchObject({
      id: "mock",
      slot: "footer",
      colSpan: 2,
      sketch: { html: "<b>x</b>" },
    });
  });
});

describe("sketch tokens", () => {
  const dashboard = new Map([
    ["--ui-primary", "#123456"],
    ["--font-sans", '"Brand</style><script>alert(1)</script>", sans-serif'],
    ["--ui-bg", "red;}body{color:red"],
    ["--ui-color-primary-500", "#654321"],
    ["--dms-sidebar-brand-height", "3rem"],
  ]);
  const read = (variable: string) => dashboard.get(variable) ?? "";

  it("gives the frame each public variable at the dashboard's value, and each --sketch-* alias pointing at it; a frame that keeps the fixed --sketch-* table or copies internal variables fails it", () => {
    const css = sketchTokensCss("dark", read, vocabulary);
    expect(css).toContain("--ui-primary:#123456;");
    expect(css).toContain("--sketch-accent:var(--ui-primary);");
    expect(css).toContain("--sketch-scheme:dark;");
    expect(css).not.toContain("--ui-color-primary-500");
    expect(css).not.toContain("--dms-sidebar-brand-height");
  });

  it("leaves out an unset or unsafe value and escapes < in a font name, so no value ends the style element; a frame that writes the value as read fails it", () => {
    const css = sketchTokensCss("light", read, vocabulary);
    expect(css).not.toMatch(/--ui-bg:/);
    expect(css).not.toMatch(/--ui-text:/);
    const drawn = new DOMParser().parseFromString(
      buildSketchDocument({ html: "<p>x</p>", height: 120 }, css),
      "text/html",
    );
    expect(drawn.querySelectorAll("script")).toHaveLength(0);
    expect(drawn.head.querySelectorAll("style")).toHaveLength(2);
    expect(drawn.head.querySelector("style")?.textContent).toContain(
      '--font-sans:"Brand\\3c /style>\\3c script>alert(1)\\3c /script>", sans-serif;',
    );
  });

  it("draws a value the sketch marks data-fixture with the sample marker; a base without the marker fails it", () => {
    const drawn = new DOMParser().parseFromString(
      buildSketchDocument(
        { html: "<b data-fixture>1,687</b>", height: 120 },
        "",
      ),
      "text/html",
    );
    expect(drawn.head.querySelector("style")?.textContent).toMatch(
      /\[data-fixture\]\{text-decoration:underline dotted var\(--ui-warning\)/,
    );
    expect(drawn.body.querySelector("b")?.hasAttribute("data-fixture")).toBe(
      true,
    );
  });
});

describe("design updates", () => {
  function fakeUpdates() {
    const listeners = new Map<string, Set<() => void>>();
    return {
      on: (event: string, listener: () => void) => {
        listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
      },
      emit: (event: string) => {
        for (const listener of listeners.get(event) ?? []) listener();
      },
    };
  }

  it("redraws at the update Vite applies after each dms:design-changed; a redraw at the event itself, before the stylesheet arrives, or at every update fails it", () => {
    const updates = fakeUpdates();
    const redraw = vi.fn();
    onDesignApplied(updates, redraw);
    updates.emit("vite:afterUpdate");
    expect(redraw).not.toHaveBeenCalled();
    updates.emit("dms:design-changed");
    expect(redraw).not.toHaveBeenCalled();
    updates.emit("vite:afterUpdate");
    updates.emit("vite:afterUpdate");
    expect(redraw).toHaveBeenCalledTimes(1);
    updates.emit("dms:design-changed");
    updates.emit("vite:afterUpdate");
    expect(redraw).toHaveBeenCalledTimes(2);
  });
});

let app: App | undefined;
let host: HTMLElement;

function mountSketch(
  sketch: PreviewSketch,
  routeParams?: Record<string, string>,
): void {
  app = createApp({
    render: () => h(BlockPreviewSketch, { sketch, routeParams }),
  });
  app.mount(host);
}

const PAGE_LINK_SKETCH: PreviewSketch = {
  html: '<a href="/mockup?name=demo&amp;page=order-edit&amp;record={{params.id}}" target="_top">Edit</a>',
  height: 120,
};

async function settle(): Promise<void> {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
}

const frame = () =>
  host.querySelector<HTMLIFrameElement>(
    "iframe[data-dms-preview-sketch-frame]",
  );

const PAGE_LINK =
  '<a href="/mockup?name=demo&amp;page=order" target="_top">Order</a>';

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  host = document.createElement("div");
  document.body.append(host);
  document.documentElement.className = "light";
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("sketch frame", () => {
  it("resolves an #anchor inside the frame's own document, not against the dashboard's URL", async () => {
    mountSketch({ html: '<a href="#top">Top</a>', height: 120 });
    await settle();
    const drawn = new DOMParser().parseFromString(
      frame()?.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    expect(drawn.querySelector("a")?.href).toBe("about:srcdoc#top");
  });

  it("is sandboxed with nothing granted and carries the CSP before the sketch", async () => {
    mountSketch({
      html: "<script>alert(1)</script><p>Body</p>",
      css: "p{color:red}",
      height: 200,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("");
    const srcdoc = frame()?.getAttribute("srcdoc") ?? "";
    const csp = srcdoc.indexOf(`content="${SKETCH_CSP}"`);
    expect(csp).toBeGreaterThan(-1);
    expect(csp).toBeLessThan(srcdoc.indexOf("p{color:red}"));
    expect(csp).toBeLessThan(srcdoc.indexOf("<p>Body</p>"));
    expect(frame()?.style.height).toBe("200px");
  });

  it("lets a sketch linking to a page of the mockup run its link relay, and nothing more, its link drawn absolute on the row on screen (fails when the link stays relative to about:srcdoc, the frame may navigate the window, or the sandbox grants more)", async () => {
    mountSketch(PAGE_LINK_SKETCH, { id: 'o"2&x' });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts");
    const drawn = new DOMParser().parseFromString(
      frame()?.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    const link = drawn.querySelector("a");
    expect(link?.href).toBe(
      `${window.location.origin}/mockup?name=demo&page=order-edit&record=o%222%26x`,
    );
    expect(link?.target).toBe("_top");
    expect(
      [...drawn.querySelectorAll("a, script")].map(
        (element) => element.tagName,
      ),
    ).toEqual(["SCRIPT", "A"]);
    expect(drawn.querySelector("script")?.textContent).toBe(SKETCH_LINK_RELAY);
  });

  it("keeps a page link opening through the relay beside anchors, SVG references and data images, as a checked sketch holds them (fails when the frame may navigate the dashboard or loses the relay)", async () => {
    mountSketch({
      html: `${PAGE_LINK}<a href="#totals">Totals</a><svg><a href="#top"><use href="#icon"/></a><image href="data:image/png;base64,AA=="/></svg>`,
      height: 120,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts");
  });

  it.each([
    ["a link to another site opened in the dashboard", '<a href="https://example.invalid/" target="_top">Out</a>'],
    ["a link to another site in another window", '<a href="https://example.invalid/" target="dashboard">Out</a>'],
    ["a link to another site opened in the frame", '<a href="https://example.invalid/">Out</a>'],
    ["a page of the mockup on another site", '<a href="https://example.invalid/mockup?name=demo&amp;page=x" target="_top">Out</a>'],
    ["an area of an image map", '<map name="m"><area href="https://example.invalid/" target="_top"></map>'],
    ["an SVG link", '<svg><a xlink:href="https://example.invalid/" target="_top"><text>Out</text></a></svg>'],
    ["an SVG animation of a link", '<svg><a href="#top"><set attributeName="href" to="https://example.invalid/"/><text>Out</text></a></svg>'],
    ["a base target", '<base target="_top"><a href="https://example.invalid/">Out</a>'],
    ["a refresh", '<meta http-equiv="refresh" content="0;url=https://example.invalid/">'],
    ["a frame of its own", `<iframe srcdoc="<a href='https://example.invalid/' target='_top'>Out</a>"></iframe>`],
    ["a declarative shadow root", '<div><template shadowrootmode="open"><a href="https://example.invalid/" target="_top">Out</a></template></div>'],
  ])(
    "grants a sketch holding %s beside a page link no navigation of the dashboard at all (fails when one page link opens the frame to every way out)",
    async (_, markup) => {
      mountSketch({ html: `${PAGE_LINK}${markup}`, height: 120 });
      await settle();
      expect(frame()?.getAttribute("sandbox")).not.toContain("navigation");
    },
  );

  it("grants no navigation to a sketch whose style sheet ends its style element to write a way out (fails when only the sketch's body is read)", async () => {
    mountSketch({
      html: `${PAGE_LINK}<a href="https://example.invalid/">Out</a>`,
      css: "</style><base target=_top><style>",
      height: 120,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).not.toContain("navigation");
  });

  it("leaves a link's row empty when the page shows none, so the page draws its sample row", async () => {
    mountSketch({
      html: '<a href="/mockup?name=demo&amp;page=order&amp;record={{params.id}}" target="_top">Open</a>',
      height: 120,
    });
    await settle();
    const drawn = new DOMParser().parseFromString(
      frame()?.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    expect(drawn.querySelector("a")?.getAttribute("href")).toBe(
      `${window.location.origin}/mockup?name=demo&page=order&record=`,
    );
  });

  it("is labelled Custom, with its caption, so it is not taken for a block", async () => {
    mountSketch({ html: "<p>x</p>", height: 320, caption: "Hero idea" });
    await settle();
    expect(
      host.querySelector("[data-dms-preview-sketch-label]")?.textContent,
    ).toBe("dms.block_preview.sketch_label");
    expect(
      host.querySelector("[data-dms-preview-sketch-caption]")?.textContent,
    ).toBe("Hero idea");
  });

  it("follows the dashboard's theme switch", async () => {
    mountSketch({ html: "<p>x</p>", height: 320 });
    await settle();
    expect(frame()?.getAttribute("srcdoc")).toContain("--sketch-scheme:light;");
    document.documentElement.className = "dark";
    await settle();
    expect(frame()?.getAttribute("srcdoc")).toContain("--sketch-scheme:dark;");
  });
});

describe("sketch links and framing", () => {
  afterEach(() => {
    previewSketchesFramed.value = true;
    Object.defineProperty(window, "parent", {
      value: window,
      configurable: true,
    });
  });

  it("admits no script in the frame but the link relay, by its hash (fails when the relay changes and the CSP still names its old hash, or the CSP admits another script)", () => {
    const hash = createHash("sha256")
      .update(SKETCH_LINK_RELAY)
      .digest("base64");
    const scriptSources = /script-src ([^;]*)/.exec(SKETCH_CSP)?.[1];
    expect(scriptSources).toBe(`'sha256-${hash}'`);
  });

  it("relays a click on a page link to the window holding the frame, in place of following it, and nothing else (fails when the relay lets the link navigate, posts another message, or relays a click off a page link)", async () => {
    const holder = document.createElement("iframe");
    document.body.append(holder);
    const sketch = holder.contentDocument;
    if (!sketch) throw new Error("jsdom drew no frame document");
    sketch.body.innerHTML =
      '<a href="https://dms.test/mockup?name=demo&amp;page=orders" target="_top"><b>Orders</b></a><p>Text</p>';
    const posted: unknown[] = [];
    const receive = (event: MessageEvent) => posted.push(event.data);
    window.addEventListener("message", receive);
    const relay = sketch.createElement("script");
    relay.textContent = SKETCH_LINK_RELAY;
    sketch.body.append(relay);
    const click = (target: Element | null) => {
      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      target?.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(click(sketch.querySelector("p"))).toBe(false);
    expect(click(sketch.querySelector("b"))).toBe(true);
    await settle();
    window.removeEventListener("message", receive);
    holder.remove();
    expect(posted).toEqual([
      {
        type: "dms-sketch-link",
        href: "https://dms.test/mockup?name=demo&page=orders",
      },
    ]);
  });

  it("opens the linked page in the mockup when the frame's relay reports a click, on the row the link names, and ignores the same message from another window (fails when a sketch link reloads the window, or any window can open a page)", async () => {
    const parent = { postMessage: vi.fn() };
    Object.defineProperty(window, "parent", {
      value: parent,
      configurable: true,
    });
    mountSketch(PAGE_LINK_SKETCH, { id: "o-2" });
    await settle();
    const data = {
      type: "dms-sketch-link",
      href: `${window.location.origin}/mockup?name=demo&page=order-edit&record=o-2`,
    };

    window.dispatchEvent(new MessageEvent("message", { data, source: window }));
    expect(parent.postMessage).not.toHaveBeenCalled();

    window.dispatchEvent(
      new MessageEvent("message", {
        data,
        source: frame()?.contentWindow ?? null,
      }),
    );
    expect(parent.postMessage).toHaveBeenCalledWith(
      {
        channel: "dms-preview",
        type: "navigate",
        id: "order-edit",
        record: "o-2",
      },
      window.location.origin,
    );
  });

  it("draws a sketch bare while the page is previewed: no hatched frame and no Custom label (fails when Preview still shows the editing frame)", async () => {
    previewSketchesFramed.value = false;
    mountSketch({ html: "<p>x</p>", height: 320, caption: "Hero idea" });
    await settle();
    const figure = host.querySelector("[data-dms-preview-sketch]");
    expect(figure?.className).not.toContain("outline-dashed");
    expect(host.querySelector("[data-dms-preview-sketch-label]")).toBeNull();
    expect(frame()).not.toBeNull();
  });
});

type Observed = { notify: () => void; targets: Element[] };
let observers: Observed[] = [];
let content = 0;

function stubResizeObserver(): void {
  observers = [];
  content = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class implements ResizeObserver {
      private readonly observed: Observed;
      constructor(callback: ResizeObserverCallback) {
        this.observed = { notify: () => callback([], this), targets: [] };
        observers.push(this.observed);
      }
      observe(target: Element): void {
        this.observed.targets.push(target);
      }
      unobserve(target: Element): void {
        this.observed.targets = this.observed.targets.filter(
          (observed) => observed !== target,
        );
      }
      disconnect(): void {
        this.observed.targets = [];
      }
    },
  );
}

const twin = () =>
  host.querySelector<HTMLIFrameElement>(
    "iframe[data-dms-preview-sketch-measure]",
  );

async function load(height: number): Promise<void> {
  content = height;
  const root = twin()?.contentDocument?.documentElement;
  if (!root) throw new Error("no twin document");
  root.getBoundingClientRect = () => new DOMRect(0, 0, 400, content);
  twin()?.dispatchEvent(new Event("load"));
  await nextTick();
}

async function relayout(height: number): Promise<void> {
  content = height;
  for (const observed of observers) {
    if (observed.targets.length > 0) observed.notify();
  }
  await nextTick();
}

describe("sketch frame height", () => {
  beforeEach(stubResizeObserver);

  it("draws the sketch's height until its markup is measured, then the markup's height (fails when the frame keeps the spec's height, leaving an empty band under a short state)", async () => {
    mountSketch({ html: "<p>Short</p>", height: 170 });
    await settle();
    expect(frame()?.style.height).toBe("170px");
    await load(89.4);
    expect(frame()?.style.height).toBe("90px");
  });

  it("grows past the spec's height for a taller state, up to the sketch bound (fails when the spec's height clips the markup or nothing caps it)", async () => {
    mountSketch({ html: "<p>Tall</p>", height: 170 });
    await settle();
    await load(1200);
    expect(frame()?.style.height).toBe("1200px");
    await relayout(5000);
    expect(frame()?.style.height).toBe("3000px");
  });

  it("follows the markup when a new width reflows it (fails when the frame is measured once)", async () => {
    mountSketch({ html: "<p>Wraps</p>", height: 170 });
    await settle();
    await load(90);
    await relayout(140);
    expect(frame()?.style.height).toBe("140px");
  });

  it("keeps its height while a new state loads, then takes the new state's (fails when a state switch drops back to the spec's height or keeps the old state's)", async () => {
    const sketch = ref<PreviewSketch>({ html: "<p>Default</p>", height: 170 });
    app = createApp({
      render: () => h(BlockPreviewSketch, { sketch: sketch.value }),
    });
    app.mount(host);
    await settle();
    await load(90);
    sketch.value = { html: "<p>Offline</p><p>Retry</p>", height: 170 };
    await settle();
    expect(twin()?.getAttribute("srcdoc")).toContain("Offline");
    expect(frame()?.style.height).toBe("90px");
    await load(160);
    expect(frame()?.style.height).toBe("160px");
    expect(observers.filter((o) => o.targets.length > 0)).toHaveLength(1);
  });

  it("ignores a document not laid out yet (fails when an empty document collapses the frame)", async () => {
    mountSketch({ html: "<p>x</p>", height: 170 });
    await settle();
    await load(0);
    expect(frame()?.style.height).toBe("170px");
  });

  it("measures on a twin whose viewport never follows the measure, so markup sized on the viewport cannot grow it in a loop (fails when the drawn frame is measured)", async () => {
    mountSketch({
      html: '<a href="/mockup?name=demo&amp;page=p" target="_top">P</a>',
      css: "body{min-height:calc(100vh + 10px)}",
      height: 200,
    });
    await settle();
    await load(210);
    await relayout(210);
    expect(frame()?.style.height).toBe("210px");
    expect(twin()?.style.height).toBe("200px");
    expect(twin()?.getAttribute("srcdoc")).toBe(
      frame()?.getAttribute("srcdoc"),
    );
  });

  it("keeps the drawn frame's sandbox and grants the twin only its document, never scripts, navigation or focus (fails when either frame grants more)", async () => {
    mountSketch({
      html: '<a href="/mockup?name=demo&amp;page=p" target="_top">P</a>',
      height: 200,
    });
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe("allow-scripts");
    expect(twin()?.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(twin()?.hasAttribute("inert")).toBe(true);
    expect(twin()?.tabIndex).toBe(-1);
    expect(twin()?.parentElement?.getAttribute("aria-hidden")).toBe("true");
  });
});
