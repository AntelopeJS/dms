// @vitest-environment jsdom
import {
  type App,
  type Component,
  type VNode,
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  ref,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StatGroup from "../layers/dms-ui/app/components/stat-group/StatGroup.vue";
import RecursiveComponent from "../layers/dms-ui/app/components/RecursiveComponent.vue";
import FlowCanvas from "../layers/dms-ui/app/components/flow-canvas/FlowCanvas.vue";
import ActivityFeed from "../layers/dms-ui/app/components/activity-feed/ActivityFeed.vue";
import KeyValueListBlock from "../layers/dms-ui/app/components/blocks/KeyValueListBlock.vue";
import StatGroupBlock from "../layers/dms-ui/app/components/blocks/StatGroupBlock.vue";
import NavCardGridBlock from "../layers/dms-ui/app/components/blocks/NavCardGridBlock.vue";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { browserRuntime, type ApiAnswer } from "./helpers/api-data-runtime";
import { stubBlockRuntime } from "./helpers/block-runtime";
import { defined } from "./helpers/defined";

type ComponentProps = NonNullable<VNode["props"]>;

interface SeenLeafProps {
  pageId?: string;
  componentId?: string;
  routeParams?: Record<string, string>;
  tag?: string;
}

let app: App | undefined;
let runtime: ReturnType<typeof browserRuntime> | undefined;
let host: HTMLDivElement;

const authFetch = vi.fn<(...args: unknown[]) => Promise<ApiAnswer>>();

async function flush(): Promise<void> {
  for (let i = 0; i < 4; i++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

function hasPropsObject(
  value: Component,
): value is Component & { props: object } {
  return "props" in value && isObject(value.props) && value.props !== null;
}

function propNamesOf(component: Component): string[] {
  return hasPropsObject(component) ? Object.keys(component.props) : [];
}

const SIMPLE_TEXT_STUBS = {
  DmsEyebrowLabel: "label",
  DmsSectionHeader: "title",
  DmsNavCard: "title",
  DmsActivityItem: "title",
};

function registerBasicUiStubs(target: App) {
  for (const name of ["UIcon", "USkeleton", "UBadge", "UTooltip"]) {
    target.component(name, (_, { attrs, slots }) =>
      h("span", { ...attrs, "data-stub": name }, slots.default?.()),
    );
  }
  target.component(
    "UButton",
    defineComponent({
      props: { label: String, icon: String },
      setup:
        (props, { attrs, slots }) =>
        () =>
          h(
            "button",
            { ...attrs, "data-icon": props.icon },
            slots.default?.() ?? props.label,
          ),
    }),
  );
  target.component(
    "DmsCardPanel",
    defineComponent({
      props: { title: String },
      setup:
        (props, { slots }) =>
        () =>
          h("div", { "data-card-panel": props.title ?? "" }, slots.default?.()),
    }),
  );
  target.component(
    "DmsAutoLink",
    defineComponent({
      props: { to: String },
      setup:
        (props, { attrs, slots }) =>
        () =>
          h("a", { ...attrs, href: props.to }, slots.default?.()),
    }),
  );
  target.component(
    "DmsIconWell",
    defineComponent({
      props: { icon: String, tone: String },
      setup: (props) => () =>
        h("i", { "data-icon": props.icon, "data-tone": props.tone }),
    }),
  );
}

function registerBlockStubs(target: App) {
  registerBasicUiStubs(target);
  for (const [name, prop] of Object.entries(SIMPLE_TEXT_STUBS)) {
    target.component(
      name,
      defineComponent({
        props: { [prop]: String },
        setup: (props) => () =>
          h("div", { [`data-${name.toLowerCase()}`]: props[prop] }),
      }),
    );
  }
  target.component(
    "DmsEmptyState",
    defineComponent({
      props: { title: String, description: String, variant: String },
      setup:
        (props, { slots }) =>
        () =>
          h("div", { "data-empty-state": props.variant ?? "no-data" }, [
            h("p", { "data-empty-title": "" }, props.title),
            props.description
              ? h("p", { "data-empty-desc": "" }, props.description)
              : null,
            slots.actions?.(),
          ]),
    }),
  );
  for (const [name, attr] of [
    ["DmsKeyValueList", "data-kv-count"],
    ["DmsStatGroup", "data-sg-count"],
  ]) {
    target.component(
      name,
      defineComponent({
        props: { items: { type: Array, default: () => [] } },
        setup: (props) => () =>
          h("div", { [attr]: String(props.items.length) }),
      }),
    );
  }
}

beforeEach(async () => {
  authFetch.mockReset().mockResolvedValue(null);
  await stubBlockRuntime(authFetch);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("provide", provide);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useSiteLayout", () => ({
    navigation: ref([]),
    categories: ref([]),
  }));
  vi.stubGlobal("useNavBadges", () => ({ navBadgeOf: () => undefined }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  runtime?.scope.stop();
  runtime = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

describe("StatGroup unified joined and cards template (S7-03)", () => {
  async function mountGroup(
    props: Partial<InstanceType<typeof StatGroup>["$props"]>,
  ) {
    app?.unmount();
    app = createApp({ render: () => h(StatGroup, props) });
    registerBlockStubs(app);
    app.mount(host);
    await flush();
  }

  it("renders joined layout with card marker, hairlines, and sm cells", async () => {
    await mountGroup({
      layout: "joined",
      label: "Status",
      items: [{ id: "a", eyebrow: "API", value: "Up", icon: "i-ph-check" }],
      itemAttrs: (index) => ({ "data-idx": String(index) }),
    });
    const root = defined(host.firstElementChild);
    expect(root.tagName).toBe("DIV");
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Status");
    expect(root.getAttribute("data-dms-atom")).toBe("card");
    const cell = defined(root.querySelector("[data-idx='0']"));
    expect(cell.className).toContain("border-s-thin");
    expect(
      defined(cell.querySelector("[data-tone]")).getAttribute("data-tone"),
    ).toBe("muted");
  });

  it("renders cards layout without outer card marker, with stacked md cells and nav tag for links", async () => {
    await mountGroup({
      layout: "cards",
      label: "Summary",
      items: [
        {
          id: "b",
          eyebrow: "Users",
          value: 42,
          icon: "i-ph-users",
          to: "/users",
        },
      ],
    });
    const root = defined(host.firstElementChild);
    expect(root.tagName).toBe("NAV");
    expect(root.getAttribute("role")).toBeNull();
    expect(root.getAttribute("data-dms-atom")).toBeNull();
    const link = defined(root.querySelector("a[href='/users']"));
    expect(link.getAttribute("data-dms-atom")).toBe("card");
    expect(link.className).not.toContain("border-s-thin");
    expect(
      defined(link.querySelector("[data-tone]")).getAttribute("data-tone"),
    ).toBe("primary");
  });

  it("renders placeholders in both layouts while loading with no items", async () => {
    await mountGroup({ layout: "joined", loading: true, skeletonCount: 2 });
    expect(host.firstElementChild?.getAttribute("aria-busy")).toBe("true");
    expect(host.querySelectorAll(".border-s-thin").length).toBe(2);

    await mountGroup({ layout: "cards", loading: true, skeletonCount: 3 });
    expect(host.querySelectorAll("[data-dms-atom='card']").length).toBe(3);
  });
});

describe("RecursiveComponent child prop forwarding (S1-35)", () => {
  it("forwards all 5 props for slotted and unslotted children, with and without colSpan", async () => {
    const seen: SeenLeafProps[] = [];
    const Leaf = defineComponent({
      props: {
        pageId: String,
        componentId: String,
        routeParams: Object,
        tag: String,
      },
      setup(props) {
        seen.push({
          pageId: props.pageId,
          componentId: props.componentId,
          routeParams: props.routeParams,
          tag: props.tag,
        });
        return () => h("span", { "data-leaf": props.tag }, props.componentId);
      },
    });
    const Container = defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("div", [
            h("header", slots.header?.()),
            h("footer", slots.footer?.()),
            h("main", slots.default?.()),
          ]),
    });

    app = createApp({
      render: () =>
        h(RecursiveComponent, {
          pageId: "p1",
          componentId: "root",
          layoutPath: "root",
          routeParams: { id: "9" },
          component: {
            id: "root",
            component: Container,
            componentName: "DmsCardPanel",
            options: {},
            children: [
              {
                id: "h1",
                slot: "header",
                component: Leaf,
                options: { tag: "slot-plain" },
                children: [],
              },
              {
                id: "h2",
                slot: "footer",
                colSpan: 2,
                component: Leaf,
                options: { tag: "slot-span" },
                children: [],
              },
              {
                id: "c1",
                component: Leaf,
                options: { tag: "child-plain" },
                children: [],
              },
              {
                id: "c2",
                colSpan: 3,
                component: Leaf,
                options: { tag: "child-span" },
                children: [],
              },
            ],
          },
        }),
    });
    app.component("DmsRecursiveComponent", RecursiveComponent);
    registerBlockStubs(app);
    runtime = browserRuntime(app);
    app.mount(host);
    await flush();

    expect(seen.map((entry) => entry.componentId)).toEqual([
      "root-child-h1",
      "root-child-h2",
      "root-child-c1",
      "root-child-c2",
    ]);
    expect(seen.every((entry) => entry.pageId === "p1")).toBe(true);
    expect(seen.map((entry) => entry.routeParams)).toEqual([
      { id: "9" },
      { id: "9" },
      { id: "9" },
      { id: "9" },
    ]);
    expect(host.querySelectorAll("[style*='grid-column']").length).toBe(2);
  });
});

describe("FlowCanvas delete badge and panel positions (S3-01, S3-05)", () => {
  it("renders all 6 panel slots when controls are off and hides bottom-center when controls are on", async () => {
    const slots = Object.fromEntries(
      [
        ["top-left", "tl"],
        ["top-center", "tc"],
        ["top-right", "tr"],
        ["bottom-left", "bl"],
        ["bottom-center", "bc"],
        ["bottom-right", "br"],
      ].map(([name, id]) => [name, () => h("span", { "data-slot": id })]),
    );
    const slotIds = () =>
      [...host.querySelectorAll("[data-slot]")].map((el) =>
        el.getAttribute("data-slot"),
      );

    const mountFlow = async (controls: boolean) => {
      app?.unmount();
      app = createApp({
        render: () =>
          h(
            FlowCanvas,
            {
              controls,
              minimap: false,
              grid: false,
              fitViewOnInit: false,
              deletableNodes: true,
              nodes: [
                {
                  id: "n1",
                  position: { x: 0, y: 0 },
                  data: {},
                  selected: true,
                },
              ],
            },
            slots,
          ),
      });
      app.config.globalProperties.$t = (key: string) => key;
      registerBlockStubs(app);
      app.component("DmsCanvasToolbar", () => h("div", { "data-toolbar": "" }));
      app.mount(host);
      await flush();
    };

    await mountFlow(false);
    expect(slotIds()).toEqual(["tl", "tc", "tr", "bl", "bc", "br"]);
    expect(
      host
        .querySelector(".dms-flow-canvas__delete-button")
        ?.getAttribute("data-icon"),
    ).toBe("i-ph-trash");

    await mountFlow(true);
    expect(slotIds()).toEqual(["tl", "tc", "tr", "bl", "br"]);
    expect(host.querySelector("[data-toolbar]")).not.toBeNull();
  });
});

describe("List blocks shared source props, useBlockItems helper, and ActivityFeed empty state (S1-21..S1-29)", () => {
  it("declares the 5 shared data-source props on all 4 list blocks", () => {
    const shared = [
      "fetchUrl",
      "fetchUrlMethod",
      "fetchOnServer",
      "periodScope",
      "realtimeTopic",
    ];
    for (const block of [
      ActivityFeed,
      KeyValueListBlock,
      StatGroupBlock,
      NavCardGridBlock,
    ]) {
      const names = propNamesOf(block);
      for (const prop of shared) expect(names).toContain(prop);
    }
  });

  async function mountBlock(component: Component, props: ComponentProps) {
    app?.unmount();
    runtime?.scope.stop();
    app = createApp({ render: () => h(component, props) });
    app.config.globalProperties.$t = (key: string) => key;
    runtime = browserRuntime(app);
    registerBlockStubs(app);
    app.mount(host);
    await flush();
  }

  it("loads fetched items through useBlockItems in all 4 list blocks", async () => {
    const cases: Array<[Component, ComponentProps, ApiAnswer, string]> = [
      [
        ActivityFeed,
        {
          componentId: "af",
          pageId: "p",
          fetchUrl: "/api/af",
          groupByDay: false,
        },
        { items: [{ id: "1", title: "Deployed" }] },
        "[data-dmsactivityitem='Deployed']",
      ],
      [
        KeyValueListBlock,
        { componentId: "kv", pageId: "p", fetchUrl: "/api/kv" },
        { items: [{ label: "Plan", value: "Pro" }] },
        "[data-kv-count='1']",
      ],
      [
        StatGroupBlock,
        { componentId: "sg", pageId: "p", fetchUrl: "/api/sg" },
        { items: [{ eyebrow: "Jobs", value: 3 }] },
        "[data-sg-count='1']",
      ],
      [
        NavCardGridBlock,
        { componentId: "nc", pageId: "p", fetchUrl: "/api/nc" },
        { items: [{ title: "Billing", icon: "i-ph-card", to: "/billing" }] },
        "[data-dmsnavcard='Billing']",
      ],
    ];
    for (const [component, props, payload, selector] of cases) {
      authFetch.mockResolvedValueOnce(payload);
      await mountBlock(component, props);
      expect(host.querySelector(selector)).not.toBeNull();
    }
  });

  it("renders ActivityFeed default empty state, custom empty state, and preserves custom load error (S1-29)", async () => {
    await mountBlock(ActivityFeed, {
      componentId: "af-empty",
      pageId: "p",
      items: [],
    });
    expect(defined(host.querySelector("[data-empty-title]")).textContent).toBe(
      "dms.activity_feed.empty_title",
    );

    await mountBlock(ActivityFeed, {
      componentId: "af-custom-empty",
      pageId: "p",
      items: [],
      empty: { title: "No events", description: "Check back later" },
    });
    expect(defined(host.querySelector("[data-empty-title]")).textContent).toBe(
      "No events",
    );
    expect(defined(host.querySelector("[data-empty-desc]")).textContent).toBe(
      "Check back later",
    );

    authFetch.mockRejectedValueOnce(new Error("boom"));
    await mountBlock(ActivityFeed, {
      componentId: "af-err",
      pageId: "p",
      fetchUrl: "/api/af-err",
    });
    expect(defined(host.querySelector("[data-empty-title]")).textContent).toBe(
      "dms.activity_feed.error_title",
    );
  });
});
