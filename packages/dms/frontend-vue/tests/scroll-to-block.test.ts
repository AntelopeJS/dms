// @vitest-environment jsdom
/**
 * A page's block is brought into view by its anchor, the key path it is
 * declared under (`summary`, `tabs.statistics`): `scrollToBlock` scrolls its
 * first element and answers whether it found it. A block that is not on
 * screen — never drawn, or unmounted since — answers false.
 *
 * @packageDocumentation
 */
import {
  computed,
  createApp,
  defineComponent,
  Fragment,
  h,
  nextTick,
  provide,
  ref,
  type App,
  type Component,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerBlockAnchor } from "../layers/dms-ui/app/entries/composables/page/blockAnchors";
import { scrollToBlock } from "../layers/dms-ui/app/utils/scrollToBlock";
import { useRealDataEngine } from "./fixtures/dataEngine";
import type { ResolvedComponentInfo } from "../layers/dms-core/app/types/page";

let app: App | undefined;
let host: HTMLDivElement;
const scrolled: Array<{ element: Element; options: unknown }> = [];

const Section = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("section", { class: "section" }, slots.default?.()),
});

const Pair = defineComponent({
  setup: () => () =>
    h(Fragment, [h("h3", { class: "pair-head" }), h("p", "body")]),
});

const Note: FunctionalComponent = () => h("p", { class: "note" }, "note");

const Split = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", { class: "split" }, [
        h("aside", slots.aside?.()),
        h("article", slots.default?.()),
      ]),
});

const resolvedChild = (
  id: string,
  component: Component,
  slot?: string,
): ResolvedComponentInfo => {
  const child: ResolvedComponentInfo = {
    id,
    component,
    options: {},
    children: [],
  };
  if (slot) child.slot = slot;
  return child;
};

async function mountPage(showSecond = ref(true)) {
  const { default: RecursiveComponent } =
    await import("../layers/dms-ui/app/components/RecursiveComponent.vue");
  const block = (
    id: string,
    component: Component,
    children: ReturnType<typeof resolvedChild>[] = [],
  ) =>
    h(RecursiveComponent, {
      component: { ...resolvedChild(id, component), children },
      pageId: "routes",
      componentId: id,
      layoutPath: id,
    });
  app = createApp({
    render: () =>
      h("main", [
        block("summary", Pair),
        showSecond.value
          ? block("tabs", Section, [resolvedChild("statistics", Section)])
          : null,
        block("explorer", Split, [
          resolvedChild("tree", Section, "aside"),
          resolvedChild("header", Pair),
        ]),
        block("note", Note),
      ]),
  });
  app.component("DmsRecursiveComponent", RecursiveComponent);
  app.mount(host);
  await nextTick();
  return showSecond;
}

beforeEach(() => {
  useRealDataEngine();
  vi.stubGlobal("useI18n", () => ({ t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("provide", provide);
  host = document.createElement("div");
  document.body.append(host);
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (
    options?: Parameters<Element["scrollIntoView"]>[0],
  ) {
    scrolled.push({ element: this, options });
  };
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("scrollToBlock", () => {
  it("scrolls a top-level block and a nested one by their key path", async () => {
    await mountPage();
    expect(scrollToBlock("tabs.statistics")).toBe(true);
    expect(scrolled.at(-1)?.element).toBe(
      host.querySelectorAll("section.section")[1],
    );
    expect(scrolled.at(-1)?.options).toEqual({ block: "start" });
    expect(scrollToBlock("summary", { behavior: "smooth" })).toBe(true);
    expect(scrolled.at(-1)).toEqual({
      element: host.querySelector(".pair-head"),
      options: { behavior: "smooth" },
    });
  });

  it("scrolls a block registered as a function (fails when it looks for the instance such a block does not have)", async () => {
    await mountPage();
    expect(scrollToBlock("note")).toBe(true);
    expect(scrolled.at(-1)?.element).toBe(host.querySelector(".note"));
  });

  it("finds the children of a block that places them in its slots", async () => {
    await mountPage();
    expect(scrollToBlock("explorer.header")).toBe(true);
    expect(scrolled.at(-1)?.element).toBe(
      host.querySelector(".split article .pair-head"),
    );
    expect(scrollToBlock("explorer.tree")).toBe(true);
    expect(scrolled.at(-1)?.element).toBe(
      host.querySelector(".split aside section"),
    );
  });

  it("forgets a nested block removed in place, and keeps its neighbour (fails when the anchor stays on the block that takes its place)", async () => {
    const { default: RecursiveComponent } =
      await import("../layers/dms-ui/app/components/RecursiveComponent.vue");
    const ids = ref(["a", "b", "c"]);
    app = createApp({
      render: () =>
        h(RecursiveComponent, {
          component: {
            ...resolvedChild("stack", Section),
            children: ids.value.map((id) => resolvedChild(id, Section)),
          },
          pageId: "routes",
          componentId: "stack",
          layoutPath: "stack",
        }),
    });
    app.component("DmsRecursiveComponent", RecursiveComponent);
    app.mount(host);
    await nextTick();
    ids.value = ["b", "c"];
    await nextTick();
    expect(scrollToBlock("stack.a")).toBe(false);
    const nested = host.querySelectorAll("section.section .section");
    expect(scrollToBlock("stack.b")).toBe(true);
    expect(scrolled.at(-1)?.element).toBe(nested[0]);
    expect(scrollToBlock("stack.c")).toBe(true);
    expect(scrolled.at(-1)?.element).toBe(nested[1]);
  });

  it("answers false for a block that is not on screen", async () => {
    const showSecond = await mountPage();
    expect(scrollToBlock("missing")).toBe(false);
    showSecond.value = false;
    await nextTick();
    expect(scrollToBlock("tabs")).toBe(false);
    expect(scrollToBlock("tabs.statistics")).toBe(false);
    expect(scrolled).toEqual([]);
  });
});

describe("registerBlockAnchor", () => {
  it("leaves an anchor to the block that took it over", () => {
    const firstApp = createApp(Section);
    const secondApp = createApp(Section);
    const first = firstApp.mount(document.createElement("div"));
    const second = secondApp.mount(document.createElement("div"));
    registerBlockAnchor("chart", first);
    registerBlockAnchor("chart", second);
    registerBlockAnchor("chart", null, first);
    expect(scrollToBlock("chart")).toBe(true);
    registerBlockAnchor("chart", null, second);
    expect(scrollToBlock("chart")).toBe(false);
    firstApp.unmount();
    secondApp.unmount();
  });
});
