// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, shallowRef, type App } from "vue";
import { useBlockPreviewEmbed } from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import {
  requestPreviewPage,
  requestSectionEdit,
} from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import type { PreviewOutboundMessage } from "../layers/dms-ui/app/entries/utils/blockPreview";

const postMessage =
  vi.fn<(message: PreviewOutboundMessage, targetOrigin: string) => void>();
let app: App | undefined;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

function framedBy({
  referrer = "",
  ancestorOrigins,
}: {
  referrer?: string;
  ancestorOrigins?: string[];
}): void {
  Object.defineProperty(window, "parent", {
    value: { postMessage },
    configurable: true,
  });
  Object.defineProperty(document, "referrer", {
    value: referrer,
    configurable: true,
  });
  Object.defineProperty(window.location, "ancestorOrigins", {
    value: ancestorOrigins,
    configurable: true,
  });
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
          initialState: undefined,
          setLocale: () => {},
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(host);
}

const targets = () => postMessage.mock.calls.map(([, target]) => target);

beforeEach(() => {
  postMessage.mockClear();
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  Reflect.deleteProperty(document, "referrer");
  Reflect.deleteProperty(window.location, "ancestorOrigins");
  vi.unstubAllGlobals();
});

describe("where the preview posts its messages", () => {
  it("posts to the dashboard's own origin in the editor (fails on a '*' target)", () => {
    framedBy({ referrer: `${window.location.origin}/mockup/shop` });
    mountPreview();
    requestPreviewPage("orders");
    requestSectionEdit({ kind: "addCategory", title: "Sales" });
    expect(targets()).toEqual([
      window.location.origin,
      window.location.origin,
      window.location.origin,
    ]);
  });

  it("posts to the origin the browser reports for its parent (fails when the docs site no longer hears the preview)", () => {
    framedBy({
      referrer: "https://docs.example/components/kpi",
      ancestorOrigins: ["https://docs.example"],
    });
    mountPreview();
    expect(targets()).toEqual(["https://docs.example"]);
  });

  it("reads the parent's origin from the referrer where the browser lists no ancestors (fails when a Firefox docs visitor gets nothing)", () => {
    framedBy({ referrer: "https://docs.example/components/kpi" });
    mountPreview();
    expect(targets()).toEqual(["https://docs.example"]);
  });

  it("keeps to its own origin when the parent's is hidden (fails on a '*' target)", () => {
    framedBy({ referrer: "", ancestorOrigins: ["null"] });
    mountPreview();
    expect(targets()).toEqual([window.location.origin]);
  });
});
