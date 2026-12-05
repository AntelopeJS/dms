// @vitest-environment jsdom
import {
  computed,
  createSSRApp,
  defineComponent,
  h,
  provide,
  type Component,
  type FunctionalComponent,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { z } from "zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecursiveComponent from "../layers/dms-ui/app/components/RecursiveComponent.vue";
import Composition from "../layers/dms-ui/app/components/composition/Composition.vue";
import { resolveComponentChildren } from "../layers/dms-ui/app/utils/componentTree";
import { COMPONENT_PREFIX, registerComponents } from "../layer-components";
import {
  COMPOSITION_ATOMS,
  MAX_COMPOSITION_DEPTH,
  MAX_COMPOSITION_NODES,
} from "../layers/dms-ui/app/entries/utils/composition";
import {
  isDeclaredSlot,
  isInternalComponent,
} from "../layers/dms-ui/app/entries/utils/pageComponents";
import CardPanel from "../layers/dms-ui/app/components/card/CardPanel.vue";
import EyebrowLabel from "../layers/dms-ui/app/components/section-header/EyebrowLabel.vue";
import SectionHeader from "../layers/dms-ui/app/components/section-header/SectionHeader.vue";
import IconWell from "../layers/dms-ui/app/components/icon-well/IconWell.vue";
import StatusPill from "../layers/dms-ui/app/components/status-pill/StatusPill.vue";
import StatGroup from "../layers/dms-ui/app/components/stat-group/StatGroup.vue";
import MeterBar from "../layers/dms-ui/app/components/meter/MeterBar.vue";
import HStack from "../layers/dms-layout/app/components/layout/HStack.vue";
import VStack from "../layers/dms-layout/app/components/layout/VStack.vue";
import { useRealDataEngine } from "./fixtures/dataEngine";
import {
  atomMarks,
  markedAtoms,
} from "../layers/dms-ui/app/entries/utils/atoms";
import { compositionMarks } from "../layers/dms-ui/app/entries/utils/compositionMarks";

type Json = z.core.util.JSONType;

const XSS = '<img src="x" onerror="window.__pwn = 1"><b id="injected">pwn</b>';
const LEAK = "0;background:url(https://example.invalid/leak)";

const registered = new Map<string, Component>();
registerComponents({
  registerComponent: (name, component) =>
    registered.set(`${COMPONENT_PREFIX}${name}`, component),
});

const replaced = new Map<string, Component>();

const normalized = (name: string) =>
  name.replace(/[^a-z0-9]/gi, "").toLowerCase();

function registry(name?: string): Component | undefined {
  if (!name) return undefined;
  const find = (components: Map<string, Component>) =>
    [...components].find(([key]) => normalized(key) === normalized(name))?.[1];
  return find(replaced) ?? find(registered);
}

const Stub: FunctionalComponent = (_, { slots }) =>
  h("span", slots.default?.());

const UAlert: FunctionalComponent<{ title?: string }> = (props, { attrs }) =>
  h("div", { ...attrs, role: "alert" }, props.title);
UAlert.props = ["title"];

function compositionPage(
  tree: Json,
  options: { [key: string]: Json } = { tree },
) {
  const [component] = resolveComponentChildren([
    {
      id: "composition",
      component: { componentName: "dms-composition", options },
    },
  ]);
  return () =>
    h(RecursiveComponent, {
      component,
      pageId: "page",
      componentId: "composition",
    });
}

function appOf(root: () => ReturnType<typeof h>) {
  const app = createSSRApp(root);
  app.component("UAlert", UAlert);
  app.component("UIcon", Stub);
  app.component("DmsRecursiveComponent", RecursiveComponent);
  return app;
}

async function renderPage(tree: Json): Promise<HTMLElement> {
  const host = document.createElement("div");
  host.innerHTML = await renderToString(appOf(compositionPage(tree)));
  return host;
}

const issues = (host: HTMLElement) =>
  [...host.querySelectorAll("[data-dms-preview-issue]")].map(
    (issue) => issue.textContent,
  );

function card(...children: Json[]): Json {
  return {
    component: "DmsCardPanel",
    props: { title: "Loyalty" },
    children,
  };
}

const pill = { component: "DmsStatusPill", props: { label: "Gold" } };

beforeEach(() => {
  useRealDataEngine();
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("provide", provide);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("resolveDmsComponent", registry);
  replaced.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a composition on a page", () => {
  it("draws its atoms by registered name, with their props, slots and text (fails when the page path does not resolve the composition or its atoms)", async () => {
    const host = await renderPage({
      component: "DmsCardPanel",
      props: { title: "Loyalty", variant: "elevated" },
      slots: { footer: ["Updated today"] },
      children: [
        {
          component: "DmsHStack",
          props: { spacing: "12px" },
          children: [
            pill,
            {
              component: "DmsEyebrowLabel",
              props: { label: "Members", tone: "primary" },
            },
          ],
        },
      ],
    });
    expect(issues(host)).toEqual([]);
    expect(host.querySelector(".dms-card")?.textContent).toContain("Loyalty");
    expect(host.querySelector(".dms-hstack")?.getAttribute("style")).toContain(
      "gap:12px",
    );
    expect(host.textContent).toContain("Gold");
    expect(host.textContent).toContain("Members");
    expect(host.textContent).toContain("Updated today");
  });

  it("draws a project's replacement of an atom in every composition (fails when a composition imports the atom instead of resolving its name)", async () => {
    replaced.set(
      "DmsStatusPill",
      defineComponent({
        props: { label: String },
        setup: (props) => () =>
          h("mark", { class: "project-pill" }, props.label),
      }),
    );
    const host = await renderPage(card(pill));
    expect(host.querySelector(".project-pill")?.textContent).toBe("Gold");
  });
});

describe("the seven attacks a composition can carry, on the page path", () => {
  const attacks: [string, Json, string][] = [
    [
      "an unknown name with innerHTML",
      { component: "x-evil", props: { innerHTML: XSS } },
      "dms.block_preview.unknown_component",
    ],
    [
      "innerHTML on a known atom",
      { component: "DmsEyebrowLabel", props: { innerHTML: XSS } },
      "dms.block_preview.invalid_prop",
    ],
    [
      "an onclick string",
      { component: "DmsStatusPill", props: { onclick: "window.__pwn = 1" } },
      "dms.block_preview.invalid_prop",
    ],
    [
      "a card asked to be a script",
      { component: "DmsCardPanel", props: { as: "script" } },
      "dms.block_preview.invalid_prop",
    ],
    [
      "a stack spacing carrying a second declaration",
      { component: "DmsHStack", props: { spacing: LEAK } },
      "dms.block_preview.invalid_prop",
    ],
    [
      "an internal component of the DMS layers",
      { component: "DmsTableRoot" },
      "dms.block_preview.unknown_component",
    ],
    [
      "a slot its atom does not declare",
      { component: "DmsIconWell", slots: { footer: [XSS] } },
      "dms.block_preview.undeclared_slot",
    ],
  ];

  it.each(attacks)(
    "draws an issue in place of %s, and the rest of the composition (fails when the composition draws the node or falls back to an element)",
    async (_, attack, issue) => {
      const host = await renderPage(card(pill, attack));
      expect(issues(host)).toEqual([issue]);
      expect(host.querySelector("#injected")).toBeNull();
      expect(host.querySelector("script")).toBeNull();
      expect(host.querySelector("x-evil")).toBeNull();
      expect(host.innerHTML).not.toContain("onclick");
      expect(host.innerHTML).not.toContain("example.invalid");
      expect(host.textContent).toContain("Gold");
    },
  );

  it("never draws an internal component, which is registered under the name (fails when only the name list guards the page)", () => {
    const internal = registered.get("DmsTableRoot");
    expect(internal && isInternalComponent(internal)).toBe(true);
    expect(Object.keys(COMPOSITION_ATOMS)).not.toContain("DmsTableRoot");
  });
});

describe("how large a composition draws", () => {
  function stackOf(atoms: number): Json {
    return {
      component: "DmsVStack",
      children: Array.from({ length: atoms - 1 }, () => pill),
    };
  }

  it(`draws ${MAX_COMPOSITION_NODES} atoms, and one issue in place of a composition of one more (fails when the cap is off by one or missing)`, async () => {
    const atLimit = await renderPage(stackOf(MAX_COMPOSITION_NODES));
    expect(issues(atLimit)).toEqual([]);
    expect(atLimit.querySelectorAll(".dms-vstack > *")).toHaveLength(
      MAX_COMPOSITION_NODES - 1,
    );
    const over = await renderPage(stackOf(MAX_COMPOSITION_NODES + 1));
    expect(issues(over)).toEqual(["dms.block_preview.too_many_nodes"]);
    expect(over.textContent).not.toContain("Gold");
  });

  it(`draws atoms nested ${MAX_COMPOSITION_DEPTH} deep, and one issue in place of a deeper composition (fails when the depth is uncapped)`, async () => {
    const nestedOf = (depth: number) =>
      Array.from({ length: depth - 1 }).reduce<Json>(
        (child) => ({ component: "DmsVStack", children: [child] }),
        pill,
      );
    const atLimit = await renderPage(nestedOf(MAX_COMPOSITION_DEPTH));
    expect(issues(atLimit)).toEqual([]);
    expect(atLimit.textContent).toContain("Gold");
    for (const depth of [
      MAX_COMPOSITION_DEPTH + 1,
      MAX_COMPOSITION_NODES,
      1500,
    ]) {
      const over = await renderPage(nestedOf(depth));
      expect(issues(over)).toEqual(["dms.block_preview.too_deep"]);
      expect(over.textContent).not.toContain("Gold");
    }
    const host = document.createElement("div");
    host.innerHTML = await renderToString(
      appOf(() => h(Composition, { tree: nestedOf(5000) })),
    );
    expect(issues(host)).toEqual(["dms.block_preview.too_deep"]);
  });

  it("draws an issue in place of an atom whose prop nests thousands of levels deep, and the rest of the tree (fails when a prop's depth overflows the stack)", async () => {
    const deepLabel = Array.from({ length: 3000 }).reduce<Json>(
      (value) => [value],
      "Gold",
    );
    const host = await renderPage(
      card(pill, { component: "DmsStatusPill", props: { label: deepLabel } }),
    );
    expect(issues(host)).toEqual(["dms.block_preview.invalid_prop"]);
    expect(host.textContent).toContain("Gold");
  });
});

describe("the contract of each atom", () => {
  const components = new Map<string, unknown>([
    ["DmsCardPanel", CardPanel],
    ["DmsHStack", HStack],
    ["DmsVStack", VStack],
    ["DmsEyebrowLabel", EyebrowLabel],
    ["DmsSectionHeader", SectionHeader],
    ["DmsIconWell", IconWell],
    ["DmsStatusPill", StatusPill],
    ["DmsStatGroup", StatGroup],
    ["DmsMeterBar", MeterBar],
  ]);
  const withProps = z.object({ props: z.record(z.string(), z.unknown()) });

  it.each(Object.entries(COMPOSITION_ATOMS))(
    "%s is a component of the DMS layers a page may draw, and its contract fills only slots it renders (fails when the contract drifts from the component)",
    (name, contract) => {
      const component = registered.get(name);
      if (!component) throw new Error(`${name} is not registered`);
      expect(isInternalComponent(component)).toBe(false);
      expect(
        contract.slots.filter((slot) => !isDeclaredSlot(name, slot)),
      ).toEqual([]);
    },
  );

  it.each(Object.entries(COMPOSITION_ATOMS))(
    "%s declares every prop its contract lets a composition pass (fails when a contract prop falls through to the element)",
    (name, contract) => {
      const loaded = components.get(name);
      expect(Object.keys(withProps.parse(loaded).props)).toEqual(
        expect.arrayContaining(Object.keys(contract.props)),
      );
    },
  );
});

describe("a composition rendered on the server", () => {
  it("hydrates on the client without a mismatch (fails when the client draws other markup than the server)", async () => {
    const tree = card(pill, {
      component: "DmsMeterBar",
      props: {
        label: "Tiers",
        legend: true,
        segments: [
          { value: 70, tone: "primary", label: "Bronze" },
          { value: 30, tone: "soft", label: "Gold" },
        ],
      },
    });
    const html = await renderToString(appOf(compositionPage(tree)));
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    appOf(compositionPage(tree)).mount(host);
    await new Promise((resolve) => setTimeout(resolve));
    const mismatches = [...warn.mock.calls, ...error.mock.calls]
      .flat()
      .filter((part) => /hydration/i.test(String(part)));
    expect(mismatches).toEqual([]);
    host.remove();
  });
});

describe("the Composition component", () => {
  it("takes the tree, the named composition and the custom component a mockup's Composition is built by as its props (fails when any reaches the element as an attribute)", () => {
    expect(
      Object.keys(
        z
          .object({ props: z.record(z.string(), z.unknown()) })
          .parse(Composition).props,
      ),
    ).toEqual(["tree", "uses", "builtBy"]);
  });

  it("draws an issue for a named composition the page sent without its tree, and nothing of the name (fails when it draws an empty node or the raw options)", async () => {
    const host = document.createElement("div");
    host.innerHTML = await renderToString(
      appOf(compositionPage(null, { uses: "loyalty-banner" })),
    );

    expect(issues(host)).toEqual(["dms.block_preview.invalid_use"]);
    expect(host.querySelector(".dms-card")).toBeNull();
  });
});

describe("the atom marks of a composition, read from its tree", () => {
  const ALONE: Json[] = [
    { component: "DmsCardPanel", props: { title: "Plain" } },
    { component: "DmsCardPanel", props: { variant: "elevated", padded: true } },
    { component: "DmsStatusPill", props: { label: "Gold" } },
    {
      component: "DmsStatusPill",
      props: { label: "Gold", variant: "outline" },
    },
    {
      component: "DmsStatGroup",
      props: { items: [{ eyebrow: "A", value: 1 }] },
    },
    {
      component: "DmsStatGroup",
      props: {
        layout: "cards",
        items: [
          { eyebrow: "B", value: 2 },
          { eyebrow: "C", value: 3 },
        ],
      },
    },
    { component: "DmsMeterBar", props: { value: 1, max: 2 } },
    { component: "DmsHStack", children: [] },
  ];

  it.each(ALONE.map((node) => [JSON.stringify(node), node] as const))(
    "are, for %s alone, the marks it draws (fails when the table drifts from what one atom marks, which another node's marks would hide in a whole tree)",
    async (_, node) => {
      const host = await renderPage(node);
      const drawn = new Set(
        markedAtoms(host).flatMap((element) =>
          atomMarks(element).map(({ atom, variant }) => `${atom}:${variant}`),
        ),
      );

      expect(
        compositionMarks(node).map(({ atom, variant }) => `${atom}:${variant}`),
      ).toEqual([...drawn].sort());
    },
  );

  it("are each mark of a tree once, sorted, from every node however deep (fails when a nested node or a slot is skipped)", () => {
    const tree: Json = {
      component: "DmsCardPanel",
      props: { variant: "elevated" },
      children: [
        { component: "DmsStatusPill", props: { label: "Gold" } },
        {
          component: "DmsHStack",
          children: [
            {
              component: "DmsStatGroup",
              props: { layout: "cards", items: [{ eyebrow: "B", value: 2 }] },
            },
            { component: "DmsStatusPill", props: { label: "Gold" } },
          ],
        },
      ],
    };

    expect(
      compositionMarks(tree).map(({ atom, variant }) => `${atom}:${variant}`),
    ).toEqual(["badge:soft", "card:default", "card:elevated"]);
  });

  it("are none for a tree that is not a composition node (fails when a broken definition throws)", () => {
    expect(compositionMarks("text")).toEqual([]);
    expect(compositionMarks({ component: 42 })).toEqual([]);
  });
});
