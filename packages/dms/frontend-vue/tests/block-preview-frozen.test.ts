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
import { FROZEN_TOAST_ID } from "../layers/dms-ui/app/entries/composables/block-preview/useFrozenNotice";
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
const BLOCKS = new Map<string, Component>([
  ["dms-probe", Probe],
  ["dms-live", Live],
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

function click(target: Element | null, init: MouseEventInit = {}): void {
  target?.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, ...init }),
  );
}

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

    expect(toastAdd).toHaveBeenCalledTimes(2);
    for (const [toast] of toastAdd.mock.calls) {
      expect(toast).toMatchObject({
        id: FROZEN_TOAST_ID,
        color: "neutral",
        title: "dms.block_preview.frozen_toast",
      });
    }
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

describe("a built block picked while inspecting", () => {
  it("selects the built block on a click on its frozen layer, with no toast (fails when the layer hides the block from the inspector, or a pick shows the notice)", async () => {
    await mountPreview([BUILT, MOCKED]);
    postFromViewer({ type: "inspect", enabled: true });

    click(find("[data-dms-preview-frozen-layer]"));

    expect(posted("select")).toMatchObject([{ path: "block-0" }]);
    expect(toastAdd).not.toHaveBeenCalled();
    expect(reached).not.toHaveBeenCalled();
  });

  it("outlines the built block under the pointer on its frozen layer (fails when hovering the layer outlines nothing)", async () => {
    await mountPreview([BUILT]);
    postFromViewer({ type: "inspect", enabled: true });

    find("[data-dms-preview-frozen-layer]")?.dispatchEvent(
      new MouseEvent("pointerover", { bubbles: true }),
    );

    expect(find(".live")?.hasAttribute("data-dms-inspect-target")).toBe(true);
  });

  it("only shows the notice on a Ctrl click, which follows no link and selects nothing (fails when the Ctrl click selects the block, follows, or is silent)", async () => {
    await mountPreview([BUILT]);
    postFromViewer({ type: "inspect", enabled: true });

    click(find("[data-dms-preview-frozen-layer]"), { ctrlKey: true });
    click(find("[data-dms-preview-frozen-layer]"), { metaKey: true });

    expect(toastAdd).toHaveBeenCalledTimes(2);
    expect(posted("select")).toEqual([]);
    expect(posted("select-page")).toEqual([]);
    expect(posted("navigate")).toEqual([]);
  });
});
