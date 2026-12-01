// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  h,
  nextTick,
  type App,
  type FunctionalComponent,
} from "vue";
import {
  collectPreviewIssues,
  resolvePreviewTree,
  type PreviewBlockTypes,
  type PreviewSketch,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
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
  it("falls back to the dashboard default when a variable is unset or unsafe", () => {
    const css = sketchTokensCss("dark", (variable) =>
      variable === "--ui-primary" ? "#123456" : "red;}</style><script>",
    );
    expect(css).toContain("--sketch-accent:#123456;");
    expect(css).toContain("--sketch-canvas:#07090b;");
    expect(css).not.toContain("<script>");
  });
});

let app: App | undefined;
let host: HTMLElement;

/** Stands in for Nuxt UI's tooltip: it draws its trigger and records the text it would show and the side it opens on. */
const UTooltip: FunctionalComponent<{
  text?: string;
  content?: { side?: string };
}> = (props, { slots }) =>
  h(
    "span",
    {
      "data-tooltip": props.text ?? "",
      "data-tooltip-side": props.content?.side ?? "",
    },
    slots.default?.(),
  );
UTooltip.props = ["text", "content"];

const UIcon: FunctionalComponent<{ name?: string }> = (props) =>
  h("i", { "data-icon": props.name });
UIcon.props = ["name"];

function mountSketch(
  sketch: PreviewSketch,
  routeParams?: Record<string, string>,
): void {
  app = createApp({
    render: () => h(BlockPreviewSketch, { sketch, routeParams }),
  });
  app.component("UTooltip", UTooltip);
  app.component("UIcon", UIcon);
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

  it("is labelled New component, its caption kept off screen behind a help icon whose tooltip shows it to the icon's right and which it describes (fails when the caption is drawn beside the label, the tooltip opens below the icon, or the icon loses its name or description)", async () => {
    mountSketch({ html: "<p>x</p>", height: 320, caption: "Hero idea" });
    await settle();
    expect(
      host.querySelector("[data-dms-preview-sketch-label]")?.textContent,
    ).toBe("dms.block_preview.sketch_label");
    const caption = host.querySelector("[data-dms-preview-sketch-caption]");
    expect(caption?.textContent?.trim()).toBe("Hero idea");
    expect(caption?.classList.contains("sr-only")).toBe(true);
    const help = host.querySelector<HTMLButtonElement>(
      "[data-dms-preview-sketch-help]",
    );
    expect(help?.tagName).toBe("BUTTON");
    expect(help?.getAttribute("aria-label")).toBe(
      "dms.block_preview.sketch_caption_help",
    );
    expect(help?.getAttribute("aria-describedby")).toBe(caption?.id);
    const tooltip = help?.closest("[data-tooltip]");
    expect(tooltip?.getAttribute("data-tooltip")).toBe("Hero idea");
    expect(tooltip?.getAttribute("data-tooltip-side")).toBe("right");
    expect(frame()?.getAttribute("title")).toBe("Hero idea");
  });

  it("draws no help icon and no caption when the sketch has no caption (fails when an empty tooltip is offered)", async () => {
    mountSketch({ html: "<p>x</p>", height: 320 });
    await settle();
    expect(host.querySelector("[data-dms-preview-sketch-help]")).toBeNull();
    expect(host.querySelector("[data-dms-preview-sketch-caption]")).toBeNull();
    expect(host.querySelector("[data-tooltip]")).toBeNull();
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
