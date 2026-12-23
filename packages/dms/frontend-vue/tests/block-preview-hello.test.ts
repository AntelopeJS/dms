// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, shallowRef, type App } from "vue";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { useBlockPreviewEmbed } from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import {
  parsePreviewOutboundMessage,
  PREVIEW_CHANNEL,
} from "../layers/dms-ui/app/entries/utils/blockPreview";

const parentWindow = { postMessage: vi.fn<(message: JsonValue) => void>() };
let app: App | undefined;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

function mountPreview(): void {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement | null>(null);
        useBlockPreviewEmbed({
          root,
          initialState: { tree: { type: "KpiCard" } },
          setLocale: () => undefined,
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(host);
}

function postFromParent(data: JsonValue): void {
  window.dispatchEvent(
    new MessageEvent("message", { data, source: window.parent }),
  );
}

const readies = () =>
  parentWindow.postMessage.mock.calls.filter(
    ([message]) => parsePreviewOutboundMessage(message)?.type === "ready",
  ).length;

beforeEach(() => {
  parentWindow.postMessage.mockClear();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("the preview handshake of /dms-preview", () => {
  it("says ready again when the parent greets it, so a parent that listened only after the preview mounted still hands it a tree (fails when the preview says ready once, at its mount)", () => {
    mountPreview();
    expect(readies()).toBe(1);
    postFromParent({ channel: PREVIEW_CHANNEL, type: "hello" });
    expect(readies()).toBe(2);
  });

  it("ignores a greeting from another channel (fails when any hello makes it answer)", () => {
    mountPreview();
    postFromParent({ channel: "other", type: "hello" });
    expect(readies()).toBe(1);
  });
});

describe("the end of a preview frame", () => {
  it("unmounts the blocks as the frame is removed, before its document is gone, and keeps those of a page the browser may bring back (fails when they outlive the document, where a copy button that unmounts crashes Chrome's tab)", () => {
    mountPreview();
    const drawn = () => document.body.firstElementChild?.childElementCount;
    const hide = (persisted: boolean) =>
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted }));

    hide(true);
    expect(drawn()).toBe(1);

    hide(false);
    expect(drawn()).toBe(0);
    app = undefined;
  });
});
