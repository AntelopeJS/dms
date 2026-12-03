// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, shallowRef, type App } from "vue";
import {
  usePreviewFrame,
  type PreviewFrame,
} from "../layers/dms-ui/app/entries/composables/block-preview/usePreviewFrame";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewInboundMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { defined } from "./helpers/defined";

let app: App | undefined;
let bridge: PreviewFrame;
const frame = shallowRef<HTMLIFrameElement | null>(null);
const posted: PreviewInboundMessage[] = [];
const onReady = vi.fn();

/** Has the preview of `source` say `ready`, as its own window. */
function sayReady(source: Window): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { channel: PREVIEW_CHANNEL, type: "ready" },
      source,
    }),
  );
}

/** A frame whose preview is mounted already: it answers a `hello` with `ready`, as `/dms-preview` does. */
function mountedPreview(): Window {
  const element = document.createElement("iframe");
  document.body.append(element);
  const preview = defined(element.contentWindow);
  vi.spyOn(preview, "postMessage").mockImplementation((message) => {
    const parsed = parsePreviewMessage(structuredClone(message));
    if (!parsed) return;
    posted.push(parsed);
    if (parsed.type === "hello") sayReady(preview);
  });
  frame.value = element;
  return preview;
}

function mountEditor(): void {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        bridge = usePreviewFrame({ frame, onReady, onSelect: () => undefined });
        return () => h("div");
      },
    }),
  );
  app.mount(host);
}

beforeEach(() => {
  posted.length = 0;
  onReady.mockClear();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  frame.value = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("the preview handshake of the editor", () => {
  it("greets a preview that said ready before the editor listened, and takes its answer as ready (fails when the editor only waits for the ready it missed, and never draws the page)", () => {
    sayReady(mountedPreview());
    mountEditor();
    expect(posted.map((message) => message.type)).toEqual(["hello"]);
    expect(onReady).toHaveBeenCalledOnce();
    expect(bridge.isReady.value).toBe(true);
  });

  it("still takes the ready of a preview that mounts after the editor listened (fails when only an answer to its greeting counts)", () => {
    const element = document.createElement("iframe");
    document.body.append(element);
    frame.value = element;
    mountEditor();
    expect(onReady).not.toHaveBeenCalled();
    sayReady(defined(element.contentWindow));
    expect(onReady).toHaveBeenCalledOnce();
    expect(bridge.isReady.value).toBe(true);
  });
});
