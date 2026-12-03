// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type App, createApp, defineComponent, h, shallowRef } from "vue";
import {
  useBlockPreviewEmbed,
  type FrameCapture,
  type FrameSettle,
} from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import {
  PREVIEW_CHANNEL,
  type PreviewState,
} from "../layers/dms-ui/app/entries/utils/blockPreview";

const parentWindow = { postMessage: vi.fn<(message: JsonValue) => void>() };
const setLocale = vi.fn();
const resizeCallbacks: Array<() => void> = [];
let app: App | undefined;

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
        useBlockPreviewEmbed({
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

const render = (scope: string) =>
  postFromParent({
    channel: PREVIEW_CHANNEL,
    type: "render",
    tree: [{ type: "Banner" }],
    scope,
  });
const drawn = (scope: string) => ({
  channel: PREVIEW_CHANNEL,
  type: "drawn",
  scope,
});
const held = () => document.querySelector("[data-dms-preview-swap-hold]");
const resizes = () =>
  sent().filter((message) => JSON.stringify(message).includes('"resize"'));
function heldSettle() {
  const releases: Array<() => void> = [];
  const settle = vi.fn<FrameSettle>(
    () => new Promise<void>((resolve) => releases.push(resolve)),
  );
  return { settle, release: () => releases.forEach((resolve) => resolve()) };
}

function mountDrawn(settle: FrameSettle): HTMLElement {
  const host = mount(undefined, undefined, { isMockupPage: true, settle });
  const page = document.createElement("p");
  page.textContent = "Page A";
  page.setAttribute("data-dms-preview-block", "");
  host.firstElementChild?.append(page);
  return host;
}

afterEach(() => {
  document
    .querySelectorAll("[data-dms-preview-swap-hold]")
    .forEach((node) => node.remove());
});

describe("the page a mockup's frame keeps on screen while the next one draws", () => {
  it("covers the frame with a copy of the page drawn when a render of another scope comes, without the attributes the preview finds blocks by, and takes it away once that render is said to be drawn (fails when the next page shows as it mounts, or the copy is read as a block)", async () => {
    const waits = heldSettle();
    mountDrawn(waits.settle);
    render("a");
    await vi.waitFor(() => expect(waits.settle).toHaveBeenCalledTimes(1));
    expect(held()).toBeNull();
    waits.release();
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("a")));

    render("b");

    expect(held()?.textContent).toBe("Page A");
    expect(held()?.querySelector("[data-dms-preview-block]")).toBeNull();
    expect(held()?.getAttribute("aria-hidden")).toBe("true");
    await vi.waitFor(() => expect(waits.settle).toHaveBeenCalledTimes(2));
    expect(held()).not.toBeNull();

    waits.release();

    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("b")));
    expect(held()).toBeNull();
  });

  it("points the copy's gradient fills and clip paths at the copy's own SVG definitions, which outlive the page's (fails when a chart's area loses its fill as the next page unmounts the page's gradient)", async () => {
    const waits = heldSettle();
    const host = mountDrawn(waits.settle);
    const chart = document.createElement("div");
    chart.innerHTML = `<svg><defs><linearGradient id="spark-1"></linearGradient><clipPath id="plot-1"></clipPath></defs><path fill="url(#spark-1)" clip-path="url('#plot-1')"></path><use href="#spark-1"></use><path fill="url(#elsewhere)"></path></svg>`;
    host.firstElementChild?.append(chart);
    render("a");
    await vi.waitFor(() => expect(waits.settle).toHaveBeenCalledTimes(1));
    waits.release();
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("a")));

    render("b");
    chart.remove();

    const copy = held();
    const [area, other] = [...(copy?.querySelectorAll("path") ?? [])];
    const fill = /#([^)'"]+)/.exec(area?.getAttribute("fill") ?? "")?.[1];
    const clip = /#([^)'"]+)/.exec(area?.getAttribute("clip-path") ?? "")?.[1];
    const used = copy?.querySelector("use")?.getAttribute("href")?.slice(1);
    expect(fill && copy?.querySelector(`[id="${fill}"]`)).toBeTruthy();
    expect(clip && copy?.querySelector(`[id="${clip}"]`)).toBeTruthy();
    expect(used).toBe(fill);
    expect(document.querySelectorAll('[id="spark-1"]')).toHaveLength(0);
    expect(other?.getAttribute("fill")).toBe("url(#elsewhere)");
  });

  it("keeps the theme the page was drawn in on its copy while the next page, which brings its own, draws under it (fails when the copy turns to the new page's theme with the frame)", async () => {
    const waits = heldSettle();
    mountDrawn(waits.settle);
    document.documentElement.classList.add("dark");
    document.documentElement.style.setProperty("--ui-probe", "night");
    render("a");
    await vi.waitFor(() => expect(waits.settle).toHaveBeenCalledTimes(1));
    waits.release();
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("a")));

    render("b");
    document.documentElement.classList.remove("dark");
    document.documentElement.style.setProperty("--ui-probe", "day");

    const copy = held();
    expect(copy instanceof HTMLElement && copy.classList.contains("dark")).toBe(
      true,
    );
    expect(
      copy instanceof HTMLElement && copy.style.getPropertyValue("--ui-probe"),
    ).toBe("night");
    document.documentElement.style.removeProperty("--ui-probe");
  });
});

describe("the page kept on screen across several renders", () => {
  it("keeps the page of the first render held for a third render that comes before the second is drawn, rather than copying the second's loading blocks (fails when each render copies the frame again)", async () => {
    const waits = heldSettle();
    mountDrawn(waits.settle);
    render("a");
    await vi.waitFor(() => expect(waits.settle).toHaveBeenCalledTimes(1));
    waits.release();
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("a")));

    render("b");
    const first = held();
    render("c");

    expect(held()).toBe(first);
    expect(
      document.querySelectorAll("[data-dms-preview-swap-hold]"),
    ).toHaveLength(1);
  });

  it("holds nothing for a render of the scope on screen, which patches the page in place, nor for the first render (fails when every render covers the frame)", async () => {
    const waits = heldSettle();
    mountDrawn(waits.settle);

    render("a");
    expect(held()).toBeNull();
    render("a");

    expect(held()).toBeNull();
  });

  it("reports no height while a page is held, and the height of the page drawn when it is released (fails when the viewer resizes to the loading page under the copy)", async () => {
    const waits = heldSettle();
    const host = mountDrawn(waits.settle);
    render("a");
    await vi.waitFor(() => expect(waits.settle).toHaveBeenCalledTimes(1));
    waits.release();
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("a")));
    render("b");
    parentWindow.postMessage.mockClear();

    resizeCallbacks.forEach((callback) => callback());

    expect(resizes()).toEqual([]);

    await vi.waitFor(() => expect(waits.settle).toHaveBeenCalledTimes(2));
    waits.release();
    await vi.waitFor(() => expect(sent()).toContainEqual(drawn("b")));

    expect(resizes()).toHaveLength(1);
    expect(host.isConnected).toBe(true);
  });

  it("lets a page that never draws show after the limit the viewer waits (fails when the copy stays over a page that cannot be drawn)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const settle = vi.fn<FrameSettle>(
        () => new Promise<void>(() => undefined),
      );
      mountDrawn(settle);
      render("a");
      render("b");
      expect(held()).not.toBeNull();

      await vi.advanceTimersByTimeAsync(2_001);

      expect(held()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds nothing in a preview that is not a mockup's page frame (fails when every embedded preview covers itself)", async () => {
    mount(undefined, undefined, { settle: async () => undefined });
    render("a");
    render("b");

    expect(held()).toBeNull();
  });
});
