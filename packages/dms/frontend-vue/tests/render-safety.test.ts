// @vitest-environment jsdom
import {
  computed,
  createSSRApp,
  createVNode,
  h,
  mergeProps,
  onMounted,
  provide,
  ref,
  useTemplateRef,
  watch,
  type Component,
  type FunctionalComponent,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecursiveComponent from "../layers/dms-ui/app/components/RecursiveComponent.vue";
import BlockPreview from "../layers/dms-ui/app/components/block-preview/BlockPreview.vue";
import TargetComponentTree from "../layers/dms-ui/app/entries/components/containers/TargetComponentTree";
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
  type PreviewNode,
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
  app.component("DmsRecursiveComponent", RecursiveComponent);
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

type NodeOptions = NonNullable<PreviewNode["options"]>;

function optionsWithOwnProto(inherited: Record<string, string>): NodeOptions {
  const options = Object.fromEntries<NodeOptions[string]>([
    ["title", "Orders"],
    ["__proto__", inherited],
  ]);
  expect(Object.keys(options)).toEqual(["title", "__proto__"]);
  return options;
}

const PROTO_PAYLOADS: Array<[string, Record<string, string>]> = [
  ["innerHTML", { innerHTML: XSS }],
  ["onclick", { onclick: "window.__pwn = 1" }],
  ["style", { style: LEAK }],
];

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

  it.each(["data-dms-atom", "data-dms-atom-variant", "DATA-DMS-ATOM"])(
    "refuses %s, so a page cannot pass an element off as an atom (fails when an option overrides the card's marker)",
    async (key) => {
      const host = await renderNode({
        componentName: "DmsCardPanel",
        options: { [key]: "badge" },
      });
      expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
      expect(host.querySelector("[data-dms-atom]")).toBeNull();
    },
  );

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

describe("an own __proto__ option, which JSON page data keeps", () => {
  it.each(PROTO_PAYLOADS)(
    "refuses a page node whose __proto__ carries %s (fails when the screen lets __proto__ through)",
    async (_, inherited) => {
      const host = await renderNode({
        componentName: "DmsCardPanel",
        options: optionsWithOwnProto(inherited),
      });
      expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
      expect(executable(host)).toBeNull();
      expect(host.innerHTML).not.toContain("example.invalid");
    },
  );

  it("refuses such a node four levels down a page tree and draws the nodes around it (fails when a nested node's __proto__ reaches its element)", async () => {
    const host = await renderNode({
      componentName: "DmsHStack",
      children: [
        {
          id: "row",
          component: {
            componentName: "DmsHStack",
            children: [
              {
                id: "card",
                component: {
                  componentName: "DmsCardPanel",
                  options: { title: "Deep" },
                  children: [
                    {
                      id: "leaf",
                      component: {
                        componentName: "DmsCardPanel",
                        options: optionsWithOwnProto({ innerHTML: XSS }),
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    });
    expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
    expect(host.querySelector(".dms-card")?.textContent).toContain("Deep");
    expect(executable(host)).toBeNull();
  });

  it("draws a notice naming __proto__ for each such block of a preview, at any depth, and nothing the key carried (fails when the preview hands the key to Vue)", async () => {
    for (const [name, value] of Object.entries({
      ref,
      watch,
      onMounted,
      useTemplateRef,
    })) {
      vi.stubGlobal(name, value);
    }
    vi.stubGlobal("useI18n", () => ({
      t: (key: string, params?: { value?: string }) =>
        `${key} ${params?.value}`,
    }));
    vi.stubGlobal("useDmsRoute", () => ({ query: {} }));
    vi.stubGlobal("useApiErrorPresenter", () => ({ resolveError: vi.fn() }));
    const tree: PreviewNode[] = [
      ...PROTO_PAYLOADS.map(([, inherited]) => ({
        type: "Panel",
        options: optionsWithOwnProto(inherited),
      })),
      {
        type: "Panel",
        options: { title: "Deep" },
        children: [
          {
            type: "Panel",
            children: [
              {
                type: "Panel",
                options: optionsWithOwnProto({ innerHTML: XSS }),
              },
            ],
          },
        ],
      },
    ];
    const host = await serverHtml(() =>
      h(BlockPreview, {
        tree,
        blockTypes: { Panel: { componentName: "DmsCardPanel" } },
      }),
    );
    const notices = [...host.querySelectorAll("[data-dms-preview-issue]")];
    expect(notices.map((notice) => notice.textContent)).toEqual(
      Array(4).fill("dms.block_preview.unsafe_option __proto__"),
    );
    expect(host.querySelector(".dms-card")?.textContent).toContain("Deep");
    expect(executable(host)).toBeNull();
    expect(host.innerHTML).not.toContain("example.invalid");
  });
});

describe("what a container hands the root of a target tree", () => {
  it.each<[string, () => NodeOptions]>([
    ["as its own key", () => ({ title: "Row", innerHTML: XSS })],
    [
      "inside a __proto__ its container merges",
      () => optionsWithOwnProto({ innerHTML: XSS }),
    ],
  ])(
    "refuses root options carrying innerHTML %s (fails when the props a container hands the root reach it unscreened)",
    async (_, containerOptions) => {
      const [targetTree] = resolveComponentChildren([
        { id: "root", component: { componentName: "DmsCardPanel" } },
      ]);
      const host = await serverHtml(() =>
        createVNode(
          TargetComponentTree,
          mergeProps(containerOptions(), {
            targetTree,
            pageId: "page",
            componentId: "target",
          }),
        ),
      );
      expect(issueOf(host)).toBe("dms.block_preview.unsafe_option");
      expect(executable(host)).toBeNull();
    },
  );
});

describe("the URL a form or a button submits to", () => {
  it("refuses a form action and a button formaction (fails when a submit URL reaches the element)", async () => {
    const hosts = await Promise.all([
      renderNode({
        componentName: "DmsCardPanel",
        options: {
          as: "form",
          action: "javascript:window.__pwn = 1",
          title: "Form",
        },
        children: [
          {
            id: "go",
            component: {
              componentName: "DmsCardPanel",
              options: { as: "button", type: "submit", title: "Go" },
            },
          },
        ],
      }),
      renderNode({
        componentName: "DmsCardPanel",
        options: {
          as: "button",
          formAction: "javascript:window.__pwn = 1",
          title: "Go",
        },
      }),
    ]);
    expect(hosts.map(issueOf)).toEqual([
      "dms.block_preview.unsafe_option",
      "dms.block_preview.unsafe_option",
    ]);
    expect(
      hosts.map((host) => host.querySelector("[action], [formaction]")),
    ).toEqual([null, null]);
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
