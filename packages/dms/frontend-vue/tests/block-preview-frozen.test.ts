// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  provide,
  ref,
  useTemplateRef,
  watch,
  type App,
  type Component,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PREVIEW_CHANNEL,
  type PreviewBlockTypes,
  type PreviewOutboundMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  FROZEN_TOAST_ID,
  useFrozenNotice,
} from "../layers/dms-ui/app/entries/composables/block-preview/useFrozenNotice";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { useRealDataEngine } from "./fixtures/dataEngine";

const BLOCK_TYPES: PreviewBlockTypes = {
  Probe: { componentName: "dms-probe" },
};
const LIVE = {
  page: "settings.security",
  api: "/dms/pages/security",
  key: "b",
};
const BUILT = { componentName: "dms-live", live: LIVE, options: {} };
const MOCKED = { type: "Probe" };
/** A built block holding a block of the spec, as an extended page draws one anchored inside it. */
const BUILT_HOLDING = {
  componentName: "dms-live-box",
  live: LIVE,
  options: {},
  children: [{ id: "mine", type: "Probe" }],
};

const parentWindow = {
  postMessage: vi.fn<(message: PreviewOutboundMessage) => void>(),
};
const toastAdd = vi.fn();
const reached = vi.fn();
let app: App | undefined;
let host: HTMLElement;
let frame = "page";

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const Probe: FunctionalComponent = () =>
  h("button", { class: "probe", onClick: reached }, "Mocked");
const Live: FunctionalComponent = () =>
  h("button", { class: "live", onClick: reached }, "Revoke all sessions");
const LiveBox: FunctionalComponent = (_props, { slots }) =>
  h("section", { class: "live-box" }, [
    h("button", { class: "live", onClick: reached }, "Revoke all sessions"),
    slots.default?.(),
  ]);
const BLOCKS = new Map<string, Component>([
  ["dms-probe", Probe],
  ["dms-live", Live],
  ["dms-live-box", LiveBox],
]);
const Plain = defineComponent({
  setup:
    (_props, { slots }) =>
    () =>
      h("span", slots.default?.()),
});

function postFromViewer(data: Record<string, JsonValue>): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { channel: PREVIEW_CHANNEL, ...data },
      source: window.parent,
      origin: window.location.origin,
    }),
  );
}

const posted = (type: PreviewOutboundMessage["type"]) =>
  parentWindow.postMessage.mock.calls
    .map(([message]) => message)
    .filter((message) => message.type === type);

const find = (selector: string) => host.querySelector<HTMLElement>(selector);
const roots = () => [
  ...host.querySelectorAll<HTMLElement>("[data-dms-preview-block]"),
];

async function mountPreview(tree: JsonValue[]): Promise<void> {
  const { default: BlockPreview } =
    await import("../layers/dms-ui/app/components/block-preview/BlockPreview.vue");
  const { default: RecursiveComponent } =
    await import("../layers/dms-ui/app/components/RecursiveComponent.vue");
  app = createApp(BlockPreview, { embed: true, blockTypes: BLOCK_TYPES });
  app.component("DmsRecursiveComponent", RecursiveComponent);
  for (const name of ["UBadge", "UAlert", "UIcon", "UTooltip"]) {
    app.component(name, Plain);
  }
  app.mount(host);
  postFromViewer({ type: "render", tree });
  await nextTick();
}

function click(
  target: Element | null,
  init: MouseEventInit = {},
  type = "click",
): void {
  target?.dispatchEvent(
    new MouseEvent(type, { bubbles: true, cancelable: true, ...init }),
  );
}

/** Lays `element` out at `box`, which jsdom draws nothing at. */
function placeAt(element: Element | null, box: DOMRect): void {
  if (element) vi.spyOn(element, "getBoundingClientRect").mockReturnValue(box);
}

/** The built box at 0,0 400×300, the spec's probe inside it at 0,100 200×50. */
function layOutHolding(): void {
  placeAt(find(".live-box"), new DOMRect(0, 0, 400, 300));
  placeAt(find(".probe"), new DOMRect(0, 100, 200, 50));
}

const ON_PROBE = { clientX: 50, clientY: 120 };
const ON_BUILT = { clientX: 300, clientY: 250 };

beforeEach(() => {
  useRealDataEngine();
  for (const [name, value] of Object.entries({
    computed,
    onMounted,
    provide,
    ref,
    useTemplateRef,
    watch,
  })) {
    vi.stubGlobal(name, value);
  }
  frame = "page";
  vi.stubGlobal("useI18n", () => ({
    t: String,
    locale: ref("en"),
    locales: ref([]),
    setLocale: vi.fn(),
  }));
  vi.stubGlobal("useToast", () => ({ add: toastAdd }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDmsRoute", () => ({ query: { frame } }));
  vi.stubGlobal("resolveDmsComponent", (name: string) => BLOCKS.get(name));
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  parentWindow.postMessage.mockClear();
  toastAdd.mockClear();
  reached.mockClear();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a built block in the viewer's page frame", () => {
  it("draws its content inert under a layer and a badge, and a mocked block with none of them (fails when a built block stays live to the pointer, or a mocked block gets the wrapper)", async () => {
    await mountPreview([BUILT, MOCKED]);

    const [built, mocked] = roots();
    expect(built?.querySelector("[data-dms-preview-frozen]")).not.toBeNull();
    const content = built?.querySelector("[data-dms-preview-frozen-content]");
    expect(content?.hasAttribute("inert")).toBe(true);
    expect(content?.querySelector(".live")).not.toBeNull();
    expect(
      built?.querySelector("[data-dms-preview-frozen-layer]"),
    ).not.toBeNull();
    expect(
      built?.querySelector("[data-dms-preview-frozen-badge]")?.textContent,
    ).toContain("dms.block_preview.frozen_badge");
    expect(mocked?.querySelector(".probe")).not.toBeNull();
    expect(mocked?.querySelector("[data-dms-preview-frozen]")).toBeNull();
    expect(mocked?.querySelector("[data-dms-preview-frozen-layer]")).toBeNull();
    expect(mocked?.querySelector("[data-dms-preview-frozen-badge]")).toBeNull();
    expect(mocked?.querySelector("[inert]")).toBeNull();
  });

  it("leaves a built block live in a frame that is not the viewer's page (fails when the Overview's frames freeze their built blocks)", async () => {
    frame = "overview";
    await mountPreview([BUILT]);

    expect(find("[data-dms-preview-frozen]")).toBeNull();
    expect(find(".live")).not.toBeNull();
  });

  it("shows one neutral toast under a fixed id on a click on its layer, and never reaches the block (fails when the click is silent, reaches the block, or each click stacks its own toast)", async () => {
    await mountPreview([BUILT]);

    click(find("[data-dms-preview-frozen-layer]"));
    click(find("[data-dms-preview-frozen-layer]"));

    expect(posted("frozen")).toHaveLength(2);
    expect(toastAdd).not.toHaveBeenCalled();
    expect(reached).not.toHaveBeenCalled();
  });

  it("keeps a block that fills its frame filling it through the wrapper and the inert content (fails when the wrapper breaks the flex column)", async () => {
    await mountPreview([BUILT]);
    postFromViewer({
      type: "render",
      tree: [BUILT],
      pageLayout: { type: "default", options: { fillHeight: true } },
    });
    await nextTick();

    const wrapper = find("[data-dms-preview-frozen]");
    const content = find("[data-dms-preview-frozen-content]");
    for (const element of [wrapper, content]) {
      expect(element?.classList.contains("flex-1")).toBe(true);
      expect(element?.classList.contains("flex-col")).toBe(true);
    }
  });
});

describe("the notice of a built block", () => {
  it("is a neutral toast under a fixed id when the preview has no embedding page, and a message to the editor when framed (fails when a framed preview draws the toast at the foot of its own tall frame, or an unframed one is silent)", () => {
    Object.defineProperty(window, "parent", {
      value: window,
      configurable: true,
    });
    useFrozenNotice()();
    expect(toastAdd).toHaveBeenCalledTimes(1);
    expect(toastAdd.mock.calls[0]?.[0]).toMatchObject({
      id: FROZEN_TOAST_ID,
      color: "neutral",
      title: "dms.block_preview.frozen_toast",
    });
    expect(posted("frozen")).toEqual([]);

    Object.defineProperty(window, "parent", {
      value: parentWindow,
      configurable: true,
    });
    useFrozenNotice()();
    expect(toastAdd).toHaveBeenCalledTimes(1);
    expect(posted("frozen")).toHaveLength(1);
  });
});

describe("a built block picked while inspecting", () => {
  it("shows the notice on a click on the built block's frozen layer, and selects nothing (fails when the click picks the built block, or passes silently)", async () => {
    await mountPreview([BUILT, MOCKED]);
    postFromViewer({ type: "inspect", enabled: true });

    click(find("[data-dms-preview-frozen-layer]"));

    expect(posted("frozen")).toHaveLength(1);
    expect(posted("select")).toEqual([]);
    expect(posted("select-page")).toEqual([]);
    expect(reached).not.toHaveBeenCalled();
  });

  it("selects and opens the spec's block drawn inside a built block under the pointer, and gives the notice on the built block around it (fails when a click on the layer resolves to the built block)", async () => {
    await mountPreview([BUILT_HOLDING]);
    postFromViewer({ type: "inspect", enabled: true });
    layOutHolding();
    const layer = find("[data-dms-preview-frozen-layer]");

    click(layer, ON_PROBE);
    click(layer, ON_PROBE, "dblclick");
    click(layer, ON_BUILT);

    expect(posted("select")).toMatchObject([{ path: "block-0.mine" }]);
    expect(posted("open")).toMatchObject([
      { path: "block-0.mine", text: { value: "Mocked" } },
    ]);
    expect(posted("frozen")).toHaveLength(1);
    expect(reached).not.toHaveBeenCalled();
  });

  it("outlines the spec's block under the pointer on a frozen layer, and nothing over the built block itself (fails when hovering the layer outlines the built block, only the block it entered on, or draws the outline again once the pointer left)", async () => {
    await mountPreview([BUILT_HOLDING]);
    postFromViewer({ type: "inspect", enabled: true });
    layOutHolding();
    const layer = find("[data-dms-preview-frozen-layer]");
    const outlined = () =>
      [...host.querySelectorAll("[data-dms-inspect-target]")].map(
        (element) => element.className,
      );

    layer?.dispatchEvent(
      new MouseEvent("pointerover", { bubbles: true, ...ON_BUILT }),
    );
    expect(outlined()).toEqual([]);

    layer?.dispatchEvent(
      new MouseEvent("pointermove", { bubbles: true, ...ON_PROBE }),
    );
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    expect(outlined()).toEqual(["probe"]);

    layer?.dispatchEvent(
      new MouseEvent("pointermove", { bubbles: true, ...ON_PROBE }),
    );
    document.documentElement.dispatchEvent(new MouseEvent("pointerleave"));
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    expect(outlined()).toEqual([]);
  });

  it("only shows the notice on a Ctrl click, which follows no link and selects nothing (fails when the Ctrl click selects the block, follows, or is silent)", async () => {
    await mountPreview([BUILT]);
    postFromViewer({ type: "inspect", enabled: true });

    click(find("[data-dms-preview-frozen-layer]"), { ctrlKey: true });
    click(find("[data-dms-preview-frozen-layer]"), { metaKey: true });

    expect(posted("frozen")).toHaveLength(2);
    expect(posted("select")).toEqual([]);
    expect(posted("select-page")).toEqual([]);
    expect(posted("navigate")).toEqual([]);
  });
});
