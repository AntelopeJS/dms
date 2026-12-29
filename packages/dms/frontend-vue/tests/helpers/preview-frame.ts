import { vi } from "vitest";
import { createApp, defineComponent, h, shallowRef, type App } from "vue";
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
  disconnect(): void {}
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

/** Makes the window's parent a stand-in for the studio, which the frame takes its messages from. */
export function parentIsStudio(): void {
  Object.defineProperty(window, "parent", {
    value: parentWindow,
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
