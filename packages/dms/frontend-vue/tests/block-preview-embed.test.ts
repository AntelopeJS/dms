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
  type FrameSettle,
} from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import { previewPreferences } from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  PREVIEW_CHANNEL,
  type PreviewState,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  parentIsStudio,
  parentIsWindow,
  parentWindow,
  postFromParent,
} from "./helpers/preview-frame";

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
  flags: {
    fixturesOnly?: boolean;
    isMockupPage?: boolean;
    settle?: FrameSettle;
  } = {},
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

const sent = () =>
  parentWindow.postMessage.mock.calls.map(([message]) => message);
const drawn = (scope: string) => ({
  channel: PREVIEW_CHANNEL,
  type: "drawn",
  scope,
});

beforeEach(() => {
  parentWindow.postMessage.mockClear();
  setLocale.mockClear();
  resizeCallbacks.length = 0;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  parentIsStudio();
  document.documentElement.className = "light";
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  parentIsWindow();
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

  it("puts back the frame's own language for a page whose render names none, after a page that named one (fails when a page without a locale shows the language of the page drawn before it, so its picture depends on the page its tab drew first)", async () => {
    mount({ tree: { type: "KpiCard" }, locale: "fr" });
    setLocale.mockClear();

    postFromParent({ channel: PREVIEW_CHANNEL, type: "render", tree: [] });
    await nextTick();

    expect(setLocale.mock.calls).toEqual([[undefined, { remember: false }]]);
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

    expect(capture).toHaveBeenCalledWith(host, expect.any(Function));
    expect(sent()).toContainEqual({
      channel: PREVIEW_CHANNEL,
      type: "capture",
      id: 7,
      image,
    });
  });

  it("holds a capture at its next step while the parent holds the frame, and answers once it lets go (fails when a held capture goes on drawing, which stalls a canvas the parent pans)", async () => {
    const image = new Blob(["webp"], { type: "image/webp" });
    mount(undefined, async (_frame, pause) => {
      await pause();
      return image;
    });
    const answer = { channel: PREVIEW_CHANNEL, type: "capture", id: 9, image };

    postFromParent({ channel: PREVIEW_CHANNEL, type: "hold", held: true });
    postFromParent({ channel: PREVIEW_CHANNEL, type: "capture", id: 9 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent()).not.toContainEqual(answer);

    postFromParent({ channel: PREVIEW_CHANNEL, type: "hold", held: false });
    await vi.waitFor(() => expect(sent()).toContainEqual(answer));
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

describe("the render an embedded preview says it drew", () => {
  const render = (scope?: string, renderId?: number) =>
    postFromParent({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [{ type: "Banner" }],
      ...(scope !== undefined && { scope }),
      ...(renderId !== undefined && { renderId }),
    });
  const inspect = (enabled: boolean) =>
    postFromParent({ channel: PREVIEW_CHANNEL, type: "inspect", enabled });
  function heldSettle() {
    const releases: Array<() => void> = [];
    const settle = vi.fn<FrameSettle>(
      () => new Promise<void>((resolve) => releases.push(resolve)),
    );
    return { settle, release: () => releases.forEach((resolve) => resolve()) };
  }
  const idle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("names the scope and the renderId of the render once the frame settled, and not as the render arrives, while its blocks still load (fails when a render is said to be drawn at once, or a parent that rendered one scope twice cannot tell which render is answered)", async () => {
    const held = heldSettle();
    const host = mount(undefined, undefined, { settle: held.settle });
    host.setAttribute("data-dms-preview-frame", "");

    render("home", 4);
    await vi.waitFor(() =>
      expect(held.settle).toHaveBeenCalledWith(host, expect.any(AbortSignal)),
    );
    await idle();

    expect(sent()).not.toContainEqual(drawn("home"));

    held.release();

    await vi.waitFor(() =>
      expect(sent()).toContainEqual({ ...drawn("home"), renderId: 4 }),
    );
  });

  it("says so whether the preview inspects or not, since Preview mode reports no layout (fails when the acknowledgment waits on what only an inspecting preview posts)", async () => {
    mount(undefined, undefined, { settle: async () => undefined });

    render("plain");
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("plain")));

    inspect(true);
    render("inspected");
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("inspected")));

    inspect(false);
    render("previewed");
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("previewed")));
  });

  it("says so again for a render of the scope it drew already, as the page reopened is rendered again (fails when a scope is told once per preview)", async () => {
    mount(undefined, undefined, { settle: async () => undefined });

    render("home");
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("home")));
    parentWindow.postMessage.mockClear();
    render("home");

    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("home")));
  });

  it("names only the render that came last when another comes before the first settled (fails when each render is told, so the first scope shows the frame early)", async () => {
    const held = heldSettle();
    mount(undefined, undefined, { settle: held.settle });

    render("home");
    render("orders");
    await vi.waitFor(() => expect(held.settle).toHaveBeenCalledTimes(2));
    held.release();

    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("orders")));
    expect(sent()).not.toContainEqual(drawn("home"));
  });

  it("names nothing for a render that has no scope, and drops the one it replaced (fails when a scope is made up, or the replaced render is still told)", async () => {
    const held = heldSettle();
    mount(undefined, undefined, { settle: held.settle });

    render("home");
    render();
    await idle();
    held.release();
    await idle();

    expect(
      sent().filter((message) => JSON.stringify(message).includes('"drawn"')),
    ).toEqual([]);
  });

  it("says nothing for a frame that cannot settle, so the parent's own limit decides (fails when a frame that never finishes loading is said to be drawn)", async () => {
    const settle = vi.fn<FrameSettle>(async () => {
      throw new Error("The page is still loading");
    });
    mount(undefined, undefined, { settle });

    render("home");
    await vi.waitFor(() => expect(settle).toHaveBeenCalled());
    await idle();

    expect(sent()).not.toContainEqual(drawn("home"));
  });

  it("says nothing once the preview is gone, and aborts the wait still polling (fails when a settle that ends after the unmount still posts, or the wait has no cancel and runs on until its own timeout)", async () => {
    const held = heldSettle();
    mount(undefined, undefined, { settle: held.settle });
    render("home");
    await vi.waitFor(() => expect(held.settle).toHaveBeenCalled());

    app?.unmount();
    app = undefined;
    held.release();
    await idle();

    expect(sent()).not.toContainEqual(drawn("home"));
    expect(held.settle.mock.calls[0]?.[1]?.aborted).toBe(true);
  });
});

describe("the wait before a render is said to be drawn", () => {
  it("names the scope once every block has its data while the markup still changes, and not before (fails when the default wait is the capture's quiet window, or ignores a block still loading)", async () => {
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: Promise.resolve(), status: "loaded" },
    });
    const host = mount();
    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-dms-preview-block", "");
    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 1440, 100),
    );
    const block = document.createElement("b");
    block.setAttribute("data-dms-block-state", "loading");
    wrapper.append(block);
    host.firstElementChild?.append(wrapper);
    let count = 0;
    const tick = setInterval(() => {
      count += 1;
      block.textContent = String(count);
    }, 5);

    try {
      postFromParent({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [{ type: "Banner" }],
        scope: "home",
      });
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(sent()).not.toContainEqual(drawn("home"));

      block.setAttribute("data-dms-block-state", "ok");
      await vi.waitFor(() => expect(sent()).toContainEqual(drawn("home")), {
        timeout: 250,
      });
    } finally {
      clearInterval(tick);
      Reflect.deleteProperty(document, "fonts");
    }
  });
});
