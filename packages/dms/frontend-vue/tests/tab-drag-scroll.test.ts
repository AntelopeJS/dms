// @vitest-environment jsdom
/**
 * A tab bar wider than its box scrolls sideways without a scrollbar: a mouse
 * drags it, a vertical wheel scrolls it, a fade marks each edge that hides
 * tabs, and the selected tab is scrolled into view. A drag never selects the
 * tab it started on; a click still does. The tab block runs Reka's tabs,
 * which select on press, and the table's tabs select on click.
 *
 * @packageDocumentation
 */
import * as vue from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabsList, TabsRoot, TabsTrigger } from "reka-ui";
import { AxeOrientation } from "../layers/dms-core/app/types/orientation";
import { Color } from "../layers/dms-core/app/types/color";
import { Size } from "../layers/dms-core/app/types/size";
import { isNull, isObject } from "../layers/dms-core/app/utils/type-check";
import type { TabProps } from "../layers/dms-ui/app/composables/tab/types/props";
import { browserRuntime } from "./helpers/api-data-runtime";
import { stubBlockRuntime } from "./helpers/block-runtime";
import {
  found,
  pressAndRelease,
  stubStripLayout,
} from "./helpers/strip-layout";

const STRIP_WIDTH = 300;
const TAB_WIDTH = 100;
const LABELS = ["One", "Two", "Three", "Four", "Five", "Six"];

let app: vue.App | undefined;
let runtime: ReturnType<typeof browserRuntime> | undefined;
let layout: ReturnType<typeof stubStripLayout> | undefined;
let reducedMotion = false;

const ITEMS = LABELS.map((label) => ({ label, slot: label.toLowerCase() }));

const Tabs = vue.defineComponent({
  props: {
    modelValue: { type: String, required: true },
    items: { type: Array<{ label: string; value: string }>, required: true },
  },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      vue.h(
        TabsRoot,
        {
          modelValue: props.modelValue,
          "onUpdate:modelValue": (value: string | number) =>
            emit("update:modelValue", value),
        },
        () =>
          vue.h(TabsList, () =>
            props.items.map((item) =>
              vue.h(TabsTrigger, { value: item.value }, () => item.label),
            ),
          ),
      );
  },
});

function useLayout(tabCount: number, isStrip: (element: Element) => boolean) {
  layout = stubStripLayout({
    isStrip,
    width: STRIP_WIDTH,
    itemWidth: tabCount > 0 ? TAB_WIDTH : 0,
  });
}

async function mountTabBlock(
  props: Partial<TabProps> = {},
  items = ITEMS,
): Promise<HTMLElement> {
  useLayout(items.length, (element) => element.role === "tablist");
  const { default: TabBlock } =
    await import("../layers/dms-ui/app/components/tab/TabBlock.vue");
  app = vue.createApp({
    render: () =>
      vue.h(TabBlock, { items, componentId: "tabs", pageId: "p", ...props }),
  });
  app.component("UTabs", Tabs);
  runtime = browserRuntime(app);
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  await vue.nextTick();
  return found(host, '[role="tablist"]');
}

const tabAt = (strip: HTMLElement, index: number) =>
  found(strip, `:scope > :nth-child(${index + 1})`);

const selectedOf = (strip: HTMLElement) =>
  strip.querySelector('[aria-selected="true"]')?.textContent;

const settle = async () => {
  await vue.nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  await vue.nextTick();
};

beforeEach(async () => {
  await stubBlockRuntime(vi.fn().mockResolvedValue(null));
  vi.stubGlobal("AxeOrientation", AxeOrientation);
  vi.stubGlobal("Color", Color);
  vi.stubGlobal("Size", Size);
  vi.stubGlobal("isObject", isObject);
  vi.stubGlobal("isNull", isNull);
  vi.stubGlobal("useI18n", () => ({ locale: vue.ref("en-US"), t: String }));
  vi.stubGlobal("useDmsAppConfig", () => ({ ui: {} }));
  reducedMotion = false;
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
});

afterEach(() => {
  app?.unmount();
  runtime?.scope.stop();
  layout?.restore();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("tab block on a bar that overflows", () => {
  it("selects the tab a click lands on", async () => {
    const strip = await mountTabBlock();
    pressAndRelease(tabAt(strip, 1), strip, 150);
    await settle();
    expect(selectedOf(strip)).toBe("Two");
  });

  it("scrolls by a drag that started on a tab, and selects nothing", async () => {
    const strip = await mountTabBlock();
    pressAndRelease(tabAt(strip, 2), strip, 250, [240, 200, 100]);
    await settle();
    expect(strip.scrollLeft).toBe(150);
    expect(selectedOf(strip)).toBe("One");
  });

  it("selects on a press that moved less than the drag threshold", async () => {
    const strip = await mountTabBlock();
    pressAndRelease(tabAt(strip, 1), strip, 150, [152]);
    await settle();
    expect(strip.scrollLeft).toBe(0);
    expect(selectedOf(strip)).toBe("Two");
  });

  it("does not follow a pointer that let go outside the bar (fails when a move with no button held drags)", async () => {
    const strip = await mountTabBlock();
    const pointer = (type: string, clientX: number, buttons: number) =>
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        buttons,
        clientX,
      });
    tabAt(strip, 1).dispatchEvent(pointer("pointerdown", 150, 1));
    document.body.dispatchEvent(pointer("pointerup", 150, 0));
    strip.dispatchEvent(pointer("pointermove", 50, 0));
    expect(strip.scrollLeft).toBe(0);
    expect(strip.style.cursor).toBe("");
  });

  it("leaves a touch press to the browser's own scroll", async () => {
    const strip = await mountTabBlock();
    pressAndRelease(tabAt(strip, 2), strip, 250, [100], "touch");
    await settle();
    expect(strip.scrollLeft).toBe(3 * TAB_WIDTH - STRIP_WIDTH + 24);
    expect(selectedOf(strip)).toBe("Three");
  });

  it("turns a vertical wheel into a sideways scroll while it has room", async () => {
    const strip = await mountTabBlock();
    const down = new WheelEvent("wheel", { deltaY: 120, cancelable: true });
    strip.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(strip.scrollLeft).toBe(120);

    strip.scrollLeft = 300;
    const past = new WheelEvent("wheel", { deltaY: 120, cancelable: true });
    strip.dispatchEvent(past);
    expect(past.defaultPrevented).toBe(false);
    expect(strip.scrollLeft).toBe(300);
  });

  it("fades the edges that hide tabs", async () => {
    const strip = await mountTabBlock();
    await settle();
    expect(strip.style.maskImage).toBe(
      "linear-gradient(to right, var(--ui-bg), var(--ui-bg) 24px, var(--ui-bg) 276px, transparent)",
    );

    strip.scrollLeft = 150;
    await settle();
    expect(strip.style.maskImage).toBe(
      "linear-gradient(to right, transparent, var(--ui-bg) 24px, var(--ui-bg) 276px, transparent)",
    );

    strip.scrollLeft = 300;
    await settle();
    expect(strip.style.maskImage).toBe(
      "linear-gradient(to right, transparent, var(--ui-bg) 24px, var(--ui-bg) 276px, var(--ui-bg))",
    );
  });

  it("scrolls a tab selected from code into view, clear of the fade", async () => {
    const strip = await mountTabBlock();
    tabAt(strip, 4).focus();
    await settle();
    expect(selectedOf(strip)).toBe("Five");
    expect(strip.scrollLeft).toBe(5 * TAB_WIDTH - STRIP_WIDTH + 24);
  });

  it("scrolls the tab the URL opens into view at once", async () => {
    vi.stubGlobal("useDmsRoute", () => ({ query: { tab: "six" } }));
    const strip = await mountTabBlock({ persistState: true });
    await settle();
    expect(selectedOf(strip)).toBe("Six");
    expect(strip.scrollLeft).toBe(300);
    expect(layout?.scrollBy).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "instant" }),
    );
  });

  it("scrolls without motion when motion is reduced", async () => {
    reducedMotion = true;
    const strip = await mountTabBlock();
    strip.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 50, cancelable: true }),
    );
    expect(layout?.scrollBy).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: "instant" }),
    );
  });
});

describe("tab block on a bar that fits", () => {
  const FEW = ITEMS.slice(0, 2);

  it("draws no fade and leaves the wheel to the page", async () => {
    const strip = await mountTabBlock({}, FEW);
    await settle();
    const wheel = new WheelEvent("wheel", { deltaY: 120, cancelable: true });
    strip.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
    expect(strip.style.maskImage).toBe("");
  });

  it("selects on press, as Reka does", async () => {
    const strip = await mountTabBlock({}, FEW);
    tabAt(strip, 1).dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }),
    );
    await settle();
    expect(selectedOf(strip)).toBe("Two");
  });
});

describe("table tabs on a bar that overflows", () => {
  async function mountTableTabs(extraProps: { flat?: boolean } = {}): Promise<{
    strip: HTMLElement;
    active: vue.Ref<string>;
  }> {
    useLayout(ITEMS.length, (element) => element.tagName === "NAV");
    const { default: TableTabs } =
      await import("../layers/dms-ui/app/entries/components/table/TableTabs");
    const active = vue.ref("one");
    app = vue.createApp({
      render: () =>
        vue.h(TableTabs, {
          tabs: ITEMS.map(({ label, slot }) => ({ id: slot, label })),
          modelValue: active.value,
          "onUpdate:modelValue": (value: string) => {
            active.value = value;
          },
          ...extraProps,
        }),
    });
    app.component("DmsLink", { render: () => vue.h("a") });
    app.component("UIcon", { render: () => vue.h("i") });
    app.component("USkeleton", { render: () => vue.h("span") });
    runtime = browserRuntime(app);
    const host = document.createElement("div");
    document.body.append(host);
    app.mount(host);
    await settle();
    return { strip: found(host, "nav"), active };
  }

  it("draws the rule under the bar", async () => {
    const { strip } = await mountTableTabs();
    expect(strip.classList).toContain("border-b-thin");
    expect(strip.classList).not.toContain("border-b-0");
  });

  it("draws no rule under a flat bar (fails when the flat bar keeps its rule class beside border-b-0, which the stylesheet order then settles in the rule's favour)", async () => {
    const { strip } = await mountTableTabs({ flat: true });
    expect(strip.classList).toContain("border-b-0");
    expect(strip.classList).not.toContain("border-b-thin");
  });

  it("swallows the click that ends a drag", async () => {
    const { strip, active } = await mountTableTabs();
    pressAndRelease(tabAt(strip, 2), strip, 250, [200, 100]);
    await settle();
    expect(strip.scrollLeft).toBe(150);
    expect(active.value).toBe("one");
  });

  it("selects the tab a click lands on, and scrolls it into view", async () => {
    const { strip, active } = await mountTableTabs();
    pressAndRelease(tabAt(strip, 3), strip, 350);
    await settle();
    expect(active.value).toBe("four");
    expect(strip.scrollLeft).toBe(4 * TAB_WIDTH - STRIP_WIDTH + 24);
  });
});
