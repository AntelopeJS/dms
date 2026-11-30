// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type App,
  createApp,
  defineComponent,
  h,
  nextTick,
  shallowRef,
} from "vue";
import {
  useBlockPreviewEmbed,
  type BlockPreviewEmbed,
  type FrameCapture,
} from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { previewPreferences } from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  PREVIEW_CHANNEL,
  type PreviewState,
} from "../layers/dms-ui/app/entries/utils/blockPreview";

const parentWindow = { postMessage: vi.fn<(message: JsonValue) => void>() };
const setLocale = vi.fn();
const resizeCallbacks: Array<() => void> = [];
let app: App | undefined;
let embed: BlockPreviewEmbed;

class FakeResizeObserver {
  constructor(callback: () => void) {
    resizeCallbacks.push(callback);
  }
  observe(): void {}
  disconnect(): void {}
}

function mount(
  initialState?: PreviewState,
  capture?: FrameCapture,
  flags: { fixturesOnly?: boolean; isMockupPage?: boolean } = {},
): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement | null>(null);
        embed = useBlockPreviewEmbed({
          root,
          initialState,
          setLocale,
          capture,
          ...flags,
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(host);
  return host;
}

function postFromParent(data: JsonValue): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data,
      source: window.parent,
    }),
  );
}

const sent = () =>
  parentWindow.postMessage.mock.calls.map(([message]) => message);

beforeEach(() => {
  parentWindow.postMessage.mockClear();
  setLocale.mockClear();
  resizeCallbacks.length = 0;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  document.documentElement.className = "light";
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.unstubAllGlobals();
});

describe("a mockup's frame hands its zoom wheel to the viewer", () => {
  const turn = (init: WheelEventInit) => {
    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    document.body.dispatchEvent(event);
    return event;
  };

  it("posts a Ctrl or ⌘ wheel turn with the pointer's point in the frame's document, and keeps the browser from zooming the page (fails when the turn is not forwarded, is posted in screen coordinates, or the page zooms itself)", () => {
    mount(undefined, undefined, { isMockupPage: true });
    parentWindow.postMessage.mockClear();

    const event = turn({
      ctrlKey: true,
      deltaX: 1,
      deltaY: -20,
      deltaMode: 1,
      clientX: 30,
      clientY: 40,
    });
    const pinch = turn({ metaKey: true, deltaY: 5 });

    expect(event.defaultPrevented).toBe(true);
    expect(pinch.defaultPrevented).toBe(true);
    expect(sent()).toEqual([
      {
        channel: PREVIEW_CHANNEL,
        type: "zoom",
        deltaX: 1,
        deltaY: -20,
        deltaMode: 1,
        x: 30,
        y: 40,
      },
      {
        channel: PREVIEW_CHANNEL,
        type: "zoom",
        deltaX: 0,
        deltaY: 5,
        deltaMode: 0,
        x: 0,
        y: 0,
      },
    ]);
  });

  it("leaves a plain wheel to the page's own scroll (fails when the wheel alone is swallowed or forwarded)", () => {
    mount(undefined, undefined, { isMockupPage: true });
    parentWindow.postMessage.mockClear();

    expect(turn({ deltaY: 40 }).defaultPrevented).toBe(false);
    expect(sent()).toEqual([]);
  });

  it("does not take the zoom wheel of a preview that is not a mockup's, which the browser zooms as it always did (fails when every embedded preview loses the browser's zoom)", () => {
    mount();
    parentWindow.postMessage.mockClear();

    expect(turn({ ctrlKey: true, deltaY: -20 }).defaultPrevented).toBe(false);
    expect(sent()).toEqual([]);
  });

  it("does not take the zoom wheel of an Overview frame on sample data, which is not the page view's (fails when fixtures-only frames are taken for the page frame)", () => {
    mount(undefined, undefined, { fixturesOnly: true });
    parentWindow.postMessage.mockClear();

    expect(turn({ ctrlKey: true, deltaY: -20 }).defaultPrevented).toBe(false);
    expect(sent()).toEqual([]);
  });

  it("stops forwarding once the preview unmounts (fails when the listener outlives the preview)", () => {
    mount(undefined, undefined, { isMockupPage: true });
    app?.unmount();
    app = undefined;
    parentWindow.postMessage.mockClear();

    expect(turn({ ctrlKey: true, deltaY: -20 }).defaultPrevented).toBe(false);
    expect(sent()).toEqual([]);
  });
});

describe("the language an embedded preview switches to", () => {
  it("switches the language a preview's user menu picks without remembering it, so the dashboard's locale cookie stays as it was (fails when the preview's language is saved for the real dashboard)", async () => {
    mount({ tree: { type: "KpiCard" }, locale: "en-GB" });
    setLocale.mockClear();

    previewPreferences.value?.setLocale("fr-FR");
    await nextTick();

    expect(setLocale.mock.calls).toEqual([["fr-FR", { remember: false }]]);
  });
});

describe("embedded block preview", () => {
  it("starts from ?state= and tells the parent it is ready", () => {
    mount({ tree: { type: "KpiCard" }, theme: "dark", locale: "fr-FR" });
    expect(embed.tree.value).toEqual({ type: "KpiCard" });
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);
    expect(setLocale).toHaveBeenCalledWith("fr-FR", { remember: false });
    expect(sent()).toContainEqual({ channel: PREVIEW_CHANNEL, type: "ready" });
  });
});

describe("the scope of the blocks an embedded preview draws", () => {
  it("draws the tree of a render message and remounts the blocks of a render that names no scope (fails when a render with no scope keeps the scope of the last)", async () => {
    mount();
    postFromParent({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [{ type: "Banner" }],
      theme: "dark",
    });
    await nextTick();
    const first = embed.scope.value;
    postFromParent({ channel: PREVIEW_CHANNEL, type: "render", tree: [] });
    await nextTick();
    expect(embed.tree.value).toEqual([]);
    expect(embed.scope.value).not.toBe(first);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("keeps the scope a render names, so the blocks stay mounted while it stays and remount when it changes (fails when each render moves the scope)", async () => {
    mount();
    const render = (scope: string) =>
      postFromParent({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [{ type: "Banner" }],
        scope,
      });

    render("home");
    const home = embed.scope.value;
    render("home");
    const again = embed.scope.value;
    render("orders");

    expect(home).toBe("home");
    expect(again).toBe(home);
    expect(embed.scope.value).toBe("orders");
  });
});

describe("the frame an embedded preview draws in", () => {
  it("holds the frame at the floor height the parent asks for, and lifts it on 0 (fails when a short page stops above the window's bottom)", async () => {
    const host = mount();
    host.setAttribute("data-dms-preview-frame", "");
    const floor = () => host.style.getPropertyValue("--dms-preview-min-height");

    postFromParent({
      channel: PREVIEW_CHANNEL,
      type: "min-height",
      height: 640,
    });
    expect(floor()).toBe("640px");

    postFromParent({ channel: PREVIEW_CHANNEL, type: "min-height", height: 0 });
    expect(floor()).toBe("0px");

    postFromParent({
      channel: PREVIEW_CHANNEL,
      type: "min-height",
      height: -5,
    });
    expect(floor()).toBe("0px");
  });

  it("keeps the transparent flag of ?state= until a render changes it", async () => {
    mount({ tree: { type: "KpiCard" }, transparent: true });
    expect(embed.transparent.value).toBe(true);
    postFromParent({ channel: PREVIEW_CHANNEL, type: "render", tree: [] });
    await nextTick();
    expect(embed.transparent.value).toBe(true);
    postFromParent({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [],
      transparent: false,
    });
    await nextTick();
    expect(embed.transparent.value).toBe(false);
  });

  it("takes the padding a render names and keeps it while renders omit it", async () => {
    mount({ tree: { type: "KpiCard" } });
    expect(embed.padding.value).toBe(undefined);
    postFromParent({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [],
      padding: false,
    });
    await nextTick();
    expect(embed.padding.value).toBe(false);
    postFromParent({ channel: PREVIEW_CHANNEL, type: "render", tree: [] });
    await nextTick();
    expect(embed.padding.value).toBe(false);
  });

  it("ignores a render whose padding is not a boolean", async () => {
    mount({ tree: { type: "KpiCard" } });
    postFromParent({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [{ type: "Banner" }],
      padding: "no",
    });
    await nextTick();
    expect(embed.scope.value).toBe("");
  });

  it("switches the theme on a theme message", async () => {
    mount({ tree: { type: "KpiCard" }, theme: "dark" });
    postFromParent({ channel: PREVIEW_CHANNEL, type: "theme", theme: "light" });
    await nextTick();
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("ignores messages from another window or another channel", async () => {
    mount({ tree: { type: "KpiCard" } });
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { channel: PREVIEW_CHANNEL, type: "render", tree: [] },
      }),
    );
    postFromParent({ channel: "other", type: "render", tree: [] });
    await nextTick();
    expect(embed.tree.value).toEqual({ type: "KpiCard" });
    expect(embed.scope.value).toBe("");
  });

  it("reports each height change and each error to the parent", () => {
    mount({ tree: { type: "KpiCard" } });
    resizeCallbacks.forEach((callback) => callback());
    embed.reportError("Nope is not a registered block type.");
    expect(sent()).toContainEqual({
      channel: PREVIEW_CHANNEL,
      type: "resize",
      height: 0,
    });
    expect(sent()).toContainEqual({
      channel: PREVIEW_CHANNEL,
      type: "error",
      message: "Nope is not a registered block type.",
    });
  });
});

describe("embedded block preview captures", () => {
  it("answers a capture request with the image of the preview's frame, under the request's id (fails when the answer carries another id or the blocks alone are drawn)", async () => {
    const image = new Blob(["webp"], { type: "image/webp" });
    const capture = vi.fn<FrameCapture>(async () => image);
    const host = mount(undefined, capture);
    host.setAttribute("data-dms-preview-frame", "");

    postFromParent({ channel: PREVIEW_CHANNEL, type: "capture", id: 7 });
    await vi.waitFor(() => expect(sent()).toHaveLength(2));

    expect(capture).toHaveBeenCalledWith(host);
    expect(sent()).toContainEqual({
      channel: PREVIEW_CHANNEL,
      type: "capture",
      id: 7,
      image,
    });
  });

  it("answers a capture it could not draw with why, so the parent never waits for an image that is not coming (fails when a failed capture stays silent)", async () => {
    mount(undefined, async () => {
      throw new Error("The page is still loading");
    });

    postFromParent({ channel: PREVIEW_CHANNEL, type: "capture", id: 8 });
    await vi.waitFor(() => expect(sent()).toHaveLength(2));

    expect(sent()).toContainEqual({
      channel: PREVIEW_CHANNEL,
      type: "capture",
      id: 8,
      error: "The page is still loading",
    });
  });
});
