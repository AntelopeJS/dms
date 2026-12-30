import { vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  ref,
  shallowRef,
  type App,
  type Component,
} from "vue";
import type { JsonValue } from "../../layers/dms-core/app/types/json";
import type { AtomConfigs } from "../../layers/dms-ui/app/entries/composables/block-preview/previewVariables";
import { useBlockPreviewEmbed } from "../../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
} from "../../layers/dms-ui/app/entries/utils/blockPreview";

export const parentWindow = {
  postMessage: vi.fn<(message: JsonValue) => void>(),
};
let app: App | undefined;

export class FakeResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/** Stubs the preview frame globals for BlockPreview tests. */
export function stubPreviewRuntime(
  resolve: (name: string) => Component | undefined,
): void {
  vi.stubGlobal("useI18n", () => ({
    t: String,
    locale: ref("en"),
    locales: ref([]),
    setLocale: vi.fn(),
  }));
  vi.stubGlobal("useDmsRoute", () => ({ query: {} }));
  vi.stubGlobal("resolveDmsComponent", resolve);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
}

/** Mounts the embed of the preview frame, over the app config's `ui` when given. */
export function mountPreview(ui?: AtomConfigs): void {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement | null>(null);
        useBlockPreviewEmbed({
          root,
          ui,
          initialState: { tree: { type: "KpiCard" } },
          setLocale: () => undefined,
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(host);
}

export function unmountPreview(): void {
  app?.unmount();
  app = undefined;
}

interface ParentWindowStub {
  postMessage: (...args: never[]) => void;
}

/** Makes the window's parent a stand-in for the studio, which the frame takes its messages from. */
export function parentIsStudio(target: ParentWindowStub = parentWindow): void {
  Object.defineProperty(window, "parent", {
    value: target,
    configurable: true,
  });
}

/** Restores `window.parent` to `window` itself. */
export function parentIsWindow(): void {
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
}

export function postFromParent(data: JsonValue): void {
  window.dispatchEvent(
    new MessageEvent("message", { data, source: window.parent }),
  );
}

export const message = (variables: JsonValue) => ({
  channel: PREVIEW_CHANNEL,
  type: "variables",
  variables,
});

export const accepts = (variables: JsonValue) =>
  parsePreviewMessage(message(variables)) !== undefined;

export const FONT = {
  family: "Geist",
  size: "14px",
  weight: "600",
  lineHeight: "20px",
  letterSpacing: "normal",
  color: "rgb(0, 0, 0)",
  align: "start",
};
