import { vi } from "vitest";
import { createApp, defineComponent, h, type ShallowRef } from "vue";
import {
  usePreviewFrame,
  type PreviewFrame,
} from "../../layers/dms-ui/app/entries/composables/block-preview/usePreviewFrame";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewInboundMessage,
} from "../../layers/dms-ui/app/entries/utils/blockPreview";
import { defined } from "./defined";

/** Has the preview of `source` say `message`, as its own window. */
export function say(
  source: Window,
  message: Record<string, Blob | number | string>,
): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { channel: PREVIEW_CHANNEL, ...message },
      source,
    }),
  );
}

/** Appends a spied iframe whose posted preview messages are recorded in `posted` (and passed to `onPost` when given). */
export function frameOf(
  posted: PreviewInboundMessage[],
  onPost?: (message: PreviewInboundMessage, target: Window) => void,
): HTMLIFrameElement {
  const element = document.createElement("iframe");
  document.body.append(element);
  const target = defined(element.contentWindow);
  vi.spyOn(target, "postMessage").mockImplementation((message) => {
    const parsed = parsePreviewMessage(structuredClone(message));
    if (!parsed) return;
    posted.push(parsed);
    onPost?.(parsed, target);
  });
  return element;
}

/** Mounts a minimal host component running `usePreviewFrame` against `frame`. */
export function mountFrameHost(
  frame: ShallowRef<HTMLIFrameElement | null>,
  onReady: () => void = () => undefined,
) {
  const host = document.createElement("div");
  document.body.append(host);
  let bridge: PreviewFrame | undefined;
  const app = createApp(
    defineComponent({
      setup() {
        bridge = usePreviewFrame({ frame, onReady, onSelect: () => undefined });
        return () => h("div");
      },
    }),
  );
  app.mount(host);
  return { app, bridge: defined(bridge) };
}
