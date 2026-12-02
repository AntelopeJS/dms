// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, type App } from "vue";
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
  sketchTokensCss,
} from "../layers/dms-ui/app/entries/utils/sketch";
import BlockPreviewSketch from "../layers/dms-ui/app/entries/components/block-preview/BlockPreviewSketch";

const BLOCK_TYPES: PreviewBlockTypes = {
  Card: { componentName: "dms-card-block" },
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

async function settle(): Promise<void> {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
}

const frame = () => host.querySelector("iframe");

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

  it("lets a sketch linking to a page of the mockup navigate the dashboard on a click, and nothing more, its link drawn absolute on the row on screen (fails when the link stays relative to about:srcdoc or the sandbox grants more)", async () => {
    mountSketch(
      {
        html: '<a href="/mockup?name=demo&amp;page=order-edit&amp;record={{params.id}}" target="_top">Edit</a>',
        height: 120,
      },
      { id: 'o"2&x' },
    );
    await settle();
    expect(frame()?.getAttribute("sandbox")).toBe(
      "allow-top-navigation-by-user-activation",
    );
    const drawn = new DOMParser().parseFromString(
      frame()?.getAttribute("srcdoc") ?? "",
      "text/html",
    );
    const link = drawn.querySelector("a");
    expect(link?.href).toBe(
      `${window.location.origin}/mockup?name=demo&page=order-edit&record=o%222%26x`,
    );
    expect(link?.target).toBe("_top");
    expect(drawn.querySelectorAll("a, script")).toHaveLength(1);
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
