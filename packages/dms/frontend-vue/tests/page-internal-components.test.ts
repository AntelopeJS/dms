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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecursiveComponent from "../layers/dms-ui/app/components/RecursiveComponent.vue";
import { resolveComponentChildren } from "../layers/dms-ui/app/utils/componentTree";
import { COMPONENT_PREFIX, registerComponents } from "../layer-components";
import {
  DMS_PAGE_SECTIONS,
  isInternalComponent,
} from "../layers/dms-ui/app/build/registry/pageComponents";
import type { ComponentInfo } from "../layers/dms-core/app/types/page";
import { useRealDataEngine } from "./fixtures/dataEngine";

const registered = new Map<string, Component>();
registerComponents({
  registerComponent: (name, component) =>
    registered.set(`${COMPONENT_PREFIX}${name}`, component),
});

const Card = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("section", { class: "card" }, [
        h("header", slots.header?.()),
        h("main", slots.default?.()),
        h("footer", slots.footer?.()),
      ]),
});

const Leaf = defineComponent({
  props: { label: String },
  setup: (props) => () => h("p", { class: "leaf" }, props.label),
});

const ModulePanel = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("section", { class: "module" }, slots.route?.()),
});

const UAlert: FunctionalComponent<{ title?: string }> = (props, { attrs }) =>
  h("div", { ...attrs, role: "alert" }, props.title);
UAlert.props = ["title"];

function registry(name?: string): Component | undefined {
  if (name === "DmsCardPanel") return Card;
  if (name === "DmsLeaf") return Leaf;
  if (name === "DmsApiSplitLayout") return ModulePanel;
  return name ? registered.get(name) : undefined;
}

async function renderPage(node: ComponentInfo): Promise<HTMLElement> {
  const [component] = resolveComponentChildren([
    { id: "node", component: node },
  ]);
  const app = createSSRApp(() =>
    h(RecursiveComponent, { component, pageId: "page", componentId: "node" }),
  );
  app.component("UAlert", UAlert);
  app.component("DmsRecursiveComponent", RecursiveComponent);
  const host = document.createElement("div");
  host.innerHTML = await renderToString(app);
  return host;
}

const issues = (host: HTMLElement) =>
  [...host.querySelectorAll("[data-dms-preview-issue]")].map(
    (issue) => issue.textContent,
  );

beforeEach(() => {
  useRealDataEngine();
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("provide", provide);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("resolveDmsComponent", registry);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a component a page names", () => {
  it("draws a notice for an internal component of the DMS layers, at any depth, and never loads its code (fails when a page resolves an internal name through the registry)", async () => {
    const internal = registered.get("DmsTableRoot");
    expect(internal).toBeDefined();
    const host = await renderPage({
      componentName: "DmsCardPanel",
      children: [
        {
          id: "table",
          component: { componentName: "DmsTableRoot", options: {} },
        },
      ],
    });
    expect(issues(host)).toEqual(["dms.block_preview.unknown_component"]);
    expect(host.querySelector(".card main")?.textContent).toBe(
      "dms.block_preview.unknown_component",
    );
  });

  it("marks only the components of a layer's app/build, less the settings sections the DMS's own pages draw (fails when a public component or a section is refused, or an internal one is not)", () => {
    const marked = (name: string) => {
      const component = registered.get(name);
      if (!component) throw new Error(`${name} is not registered`);
      return isInternalComponent(component);
    };
    expect(marked("DmsTableRoot")).toBe(true);
    expect(marked("DmsCardPanel")).toBe(false);
    expect(marked("DmsSectionBlock")).toBe(false);
    expect([...DMS_PAGE_SECTIONS].filter(marked)).toEqual([]);
  });
});

describe("a slot a page fills", () => {
  it("draws a child placed in a slot its public parent does not render as a notice in the default slot, and the declared slots as they are (fails when the page path passes any slot through)", async () => {
    const host = await renderPage({
      componentName: "DmsCardPanel",
      children: [
        {
          id: "title",
          slot: "header",
          component: { componentName: "DmsLeaf", options: { label: "Head" } },
        },
        {
          id: "evil",
          slot: "evil",
          component: { componentName: "DmsLeaf", options: { label: "Evil" } },
        },
      ],
    });
    expect(host.querySelector(".card header")?.textContent).toBe("Head");
    expect(host.querySelector(".card main")?.textContent).toBe(
      "dms.block_preview.undeclared_slot",
    );
    expect(host.textContent).not.toContain("Evil");
  });

  it("passes any slot through a component the DMS layers do not declare (fails when a module's component loses the slots it renders)", async () => {
    const host = await renderPage({
      componentName: "DmsApiSplitLayout",
      children: [
        {
          id: "route",
          slot: "route",
          component: { componentName: "DmsLeaf", options: { label: "Route" } },
        },
      ],
    });
    expect(host.querySelector(".module")?.textContent).toBe("Route");
    expect(issues(host)).toEqual([]);
  });
});
