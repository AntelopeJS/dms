// @vitest-environment jsdom
import {
  computed,
  createSSRApp,
  h,
  provide,
  type Component,
  type FunctionalComponent,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecursiveComponent from "../layers/dms-ui/app/components/RecursiveComponent.vue";
import CardPanel from "../layers/dms-ui/app/components/card/CardPanel.vue";
import EyebrowLabel from "../layers/dms-ui/app/components/section-header/EyebrowLabel.vue";
import SectionHeader from "../layers/dms-ui/app/components/section-header/SectionHeader.vue";
import MeterBar from "../layers/dms-ui/app/components/meter/MeterBar.vue";
import ListRow from "../layers/dms-ui/app/components/list-row/ListRow.vue";
import HStack from "../layers/dms-layout/app/components/layout/HStack.vue";
import VStack from "../layers/dms-layout/app/components/layout/VStack.vue";
import StackSpacer from "../layers/dms-layout/app/components/layout/StackSpacer.vue";
import { resolveComponentChildren } from "../layers/dms-ui/app/utils/componentTree";
import {
  cssLength,
  isUnsafeOptionKey,
  safeTag,
} from "../layers/dms-ui/app/entries/utils/renderSafety";
import {
  collectPreviewIssues,
  resolvePreviewTree,
  type PreviewBlockTypes,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { ComponentInfo } from "../layers/dms-core/app/types/page";
import { useRealDataEngine } from "./fixtures/dataEngine";

const XSS = '<img src="x" onerror="window.__pwn = 1"><b id="injected">pwn</b>';
const LEAK = "0;background:url(https://example.invalid/leak)";

const REGISTRY = new Map<string, Component>([
  ["DmsCardPanel", CardPanel],
  ["DmsHStack", HStack],
  ["DmsRecursiveComponent", RecursiveComponent],
]);

const BLOCK_TYPES: PreviewBlockTypes = {
  KpiCard: { componentName: "dms-kpi-card" },
  Card: { componentName: "dms-card-block", slots: ["actions", "footer"] },
  Tab: {
    componentName: "dms-tabs",
    dynamicSlots: { optionPath: "items", idKey: "slot" },
  },
  Section: { componentName: "dms-section-block" },
};

const UAlert: FunctionalComponent<{ title?: string }> = (props, { attrs }) =>
  h("div", { ...attrs, role: "alert" }, props.title);
UAlert.props = ["title"];

async function serverHtml(
  root: () => ReturnType<typeof h>,
): Promise<HTMLElement> {
  const app = createSSRApp(root);
  app.component("UAlert", UAlert);
  const host = document.createElement("div");
  host.innerHTML = await renderToString(app);
  return host;
}

function renderNode(node: ComponentInfo): Promise<HTMLElement> {
  const [component] = resolveComponentChildren([
    { id: "node", component: node },
  ]);
  return serverHtml(() =>
    h(RecursiveComponent, { component, pageId: "page", componentId: "node" }),
  );
}

const issueOf = (host: HTMLElement) =>
  host.querySelector("[data-dms-preview-issue]")?.textContent;

const executable = (host: HTMLElement) =>
  host.querySelector("script, [onclick], img[onerror], #injected");

beforeEach(() => {
  useRealDataEngine();
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("provide", provide);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("resolveDmsComponent", (name?: string) =>
    name ? REGISTRY.get(name) : undefined,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the seven attacks a page tree can carry", () => {
  it("draws a known component with its options (fails when the renderer refuses every node)", async () => {
    const host = await renderNode({
      componentName: "DmsCardPanel",
      options: { title: "Orders" },
    });
    expect(host.querySelector(".dms-card")?.textContent).toContain("Orders");
    expect(issueOf(host)).toBeUndefined();
  });

  it("draws an issue for a name no component has (fails when an unknown name falls back to a div taking the options)", async () => {
    const host = await renderNode({
      componentName: "TotallyUnknown",
      options: { innerHTML: XSS },
    });
    expect(issueOf(host)).toBe("dms.block_preview.unknown_component");
    expect(executable(host)).toBeNull();
  });

  it("draws a card asked to be a script as a div (fails when as reaches the element unchecked)", async () => {
    const host = await renderNode({
      componentName: "DmsCardPanel",
      options: { as: "script", title: "x" },
    });
    expect(host.querySelector(".dms-card")?.tagName).toBe("DIV");
    expect(executable(host)).toBeNull();
  });

  it("refuses innerHTML on a known component (fails when an option falls through to its element)", async () => {
    const host = await renderNode({
      componentName: "DmsCardPanel",
      options: { innerHTML: XSS },
    });
    expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
    expect(executable(host)).toBeNull();
  });

  it("refuses an onclick string (fails when an event handler attribute reaches the element)", async () => {
    const host = await renderNode({
      componentName: "DmsCardPanel",
      options: { onclick: "window.__pwn = 99" },
    });
    expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
    expect(executable(host)).toBeNull();
  });

  it("keeps a stack's style to its own declarations when its spacing carries more (fails when spacing is copied into style)", async () => {
    const host = await renderNode({
      componentName: "DmsHStack",
      options: { spacing: LEAK },
    });
    const style = host.querySelector(".dms-hstack")?.getAttribute("style");
    expect(style).toContain("gap:8px");
    expect(style).not.toContain("background");
  });

  it("refuses a tag handed to the page renderer, named as a node, as its component (fails when RecursiveComponent draws a string)", async () => {
    const host = await renderNode({
      componentName: "DmsRecursiveComponent",
      options: {
        component: {
          component: "script",
          componentName: "Payload",
          options: { textContent: "window.__pwn = 1" },
          children: [],
        },
        pageId: "page",
        componentId: "payload",
      },
    });
    expect(issueOf(host)).toBe("dms.block_preview.unknown_component");
    expect(executable(host)).toBeNull();
  });

  it("does not draw an internal component in a preview (fails when the preview resolves a name outside the block registry)", () => {
    const [node] = resolvePreviewTree(
      { componentName: "DmsTableRoot" },
      BLOCK_TYPES,
    );
    expect(node.issue).toEqual({ key: "unknown_block", name: "DmsTableRoot" });
  });

  it("refuses a child placed in a slot its block does not declare (fails when the preview passes any slot through)", () => {
    const [card] = resolvePreviewTree(
      {
        type: "Card",
        children: [
          { id: "head", type: "KpiCard", slot: "actions" },
          { id: "evil", type: "KpiCard", slot: "evil" },
        ],
      },
      BLOCK_TYPES,
    );
    expect(card.children[0]).toMatchObject({ slot: "actions" });
    expect(card.children[0].issue).toBeUndefined();
    expect(card.children[1]).not.toHaveProperty("slot");
    expect(collectPreviewIssues([card])).toEqual([
      { key: "undeclared_slot", name: "Card", value: "evil" },
    ]);
  });
});

describe("a preview tree's options and slots", () => {
  it("refuses a registered block whose options would write into the page (fails when only URL options are checked)", () => {
    const nodes = resolvePreviewTree(
      [
        { type: "KpiCard", options: { innerHTML: XSS } },
        { type: "KpiCard", options: { ONCLICK: "window.__pwn = 1" } },
      ],
      BLOCK_TYPES,
    );
    expect(nodes.map((node) => node.issue)).toEqual([
      { key: "unsafe_option", name: "KpiCard", value: "innerHTML" },
      { key: "unsafe_option", name: "KpiCard", value: "ONCLICK" },
    ]);
  });

  it("accepts the slots a tab's items name, and only those (fails when dynamic slots are not read from the options)", () => {
    const [tabs] = resolvePreviewTree(
      {
        type: "Tab",
        options: { items: [{ label: "Details", slot: "details" }] },
        children: [
          { id: "a", type: "KpiCard", slot: "details" },
          { id: "b", type: "KpiCard", slot: "history" },
        ],
      },
      BLOCK_TYPES,
    );
    expect(collectPreviewIssues([tabs])).toEqual([
      { key: "undeclared_slot", name: "Tab", value: "history" },
    ]);
  });

  it("passes any slot through a block that declares none (fails when a block without a slot contract refuses the slots its component renders)", () => {
    const [section] = resolvePreviewTree(
      {
        type: "Section",
        children: [{ id: "foot", type: "KpiCard", slot: "footer" }],
      },
      BLOCK_TYPES,
    );
    expect(section.children[0]).toMatchObject({ slot: "footer" });
    expect(collectPreviewIssues([section])).toEqual([]);
  });
});

describe("atoms that render a tag their caller names", () => {
  it.each<[string, Component]>([
    ["DmsCardPanel", CardPanel],
    ["DmsEyebrowLabel", EyebrowLabel],
    ["DmsSectionHeader", SectionHeader],
    ["DmsMeterBar", MeterBar],
    ["DmsListRow", ListRow],
  ])(
    "%s renders no script when as names one (fails when as reaches the element unchecked)",
    async (_, atom) => {
      const host = await serverHtml(() =>
        h(atom, { as: "script", title: "x", label: "x", value: 1 }),
      );
      expect(host.querySelector("script")).toBeNull();
      expect(host.innerHTML).not.toBe("");
    },
  );

  it("keeps the tags its callers use and refuses the ones that run or embed (fails when the list lets a script, a frame or a link through)", () => {
    expect(
      ["section", "article", "li", "dt", "h2", "form", "button"].map((tag) =>
        safeTag(tag, "div"),
      ),
    ).toEqual(["section", "article", "li", "dt", "h2", "form", "button"]);
    expect(
      ["script", "SCRIPT", "iframe", "object", "a", "style", undefined].map(
        (tag) => safeTag(tag, "div"),
      ),
    ).toEqual(Array(7).fill("div"));
  });
});

describe("stack values written into style", () => {
  it.each<[string, Component, Record<string, string>]>([
    [
      "DmsHStack",
      HStack,
      { grow: "1;background:url(https://example.invalid/leak)" },
    ],
    ["DmsVStack", VStack, { spacing: LEAK }],
    [
      "DmsStackSpacer",
      StackSpacer,
      { minSize: LEAK, maxSize: LEAK, grow: LEAK },
    ],
  ])(
    "%s writes no declaration of its own from a prop (fails when a value is copied into style)",
    async (_, stack, props) => {
      const host = await serverHtml(() => h(stack, props));
      expect(host.innerHTML).not.toContain("background");
    },
  );

  it("reads a CSS length as one token (fails when a value with a second declaration, a function or a bare number passes)", () => {
    expect(["0", "12px", "1.5rem", ".5em", "50%"].map(cssLength)).toEqual([
      "0",
      "12px",
      "1.5rem",
      ".5em",
      "50%",
    ]);
    expect(
      [LEAK, "12", "-4px", "12 px", "calc(1px)", "var(--gap)", ""].map(
        cssLength,
      ),
    ).toEqual(Array(7).fill(undefined));
  });
});

describe("option keys a page node may not set", () => {
  it("refuses keys Vue writes into the element as markup, script or style, in any case (fails when the browser's lowercasing reopens one)", () => {
    const refused = [
      "innerHTML",
      "textContent",
      "srcdoc",
      "SRCDOC",
      "style",
      "Style",
      "onclick",
      "ONCLICK",
      "oNclick",
      "onmouseOver",
      ".innerHTML",
      "^onclick",
    ];
    expect(refused.filter((key) => !isUnsafeOptionKey(key))).toEqual([]);
  });

  it("keeps listeners, which Vue drops when they are not functions, and ordinary props (fails when every on-prefixed key is refused)", () => {
    const kept = ["onClick", "onLabel", "title", "class", "items", "spacing"];
    expect(kept.filter(isUnsafeOptionKey)).toEqual([]);
  });
});
