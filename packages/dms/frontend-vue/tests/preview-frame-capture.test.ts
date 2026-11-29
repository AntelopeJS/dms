// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  shallowRef,
  type App,
} from "vue";
import {
  CAPTURE_TIMEOUT_MS,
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
let iframe: HTMLIFrameElement;
let target: Window;
const frame = shallowRef<HTMLIFrameElement | null>(null);
const posted: PreviewInboundMessage[] = [];

function mount(): void {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        bridge = usePreviewFrame({
          frame,
          onReady: () => undefined,
          onSelect: () => undefined,
        });
        return () => h("div");
      },
    }),
  );
  app.mount(host);
}

function frameOf(): HTMLIFrameElement {
  const element = document.createElement("iframe");
  document.body.append(element);
  vi.spyOn(defined(element.contentWindow), "postMessage").mockImplementation(
    (message) => {
      const parsed = parsePreviewMessage(structuredClone(message));
      if (parsed) posted.push(parsed);
    },
  );
  return element;
}

/** Has the preview of `source` say `message`, as its own window. */
function say(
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

const requestIds = () =>
  posted.flatMap((message) => (message.type === "capture" ? [message.id] : []));

const png = (name: string) => new Blob([name], { type: "image/png" });

beforeEach(() => {
  posted.length = 0;
  iframe = frameOf();
  target = defined(iframe.contentWindow);
  frame.value = iframe;
  mount();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  frame.value = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("capturing a preview", () => {
  it("pairs each image with the request it answers, whatever order the answers come in (fails when answers are matched in the order they were asked)", async () => {
    say(target, { type: "ready" });
    const first = bridge.capture();
    const second = bridge.capture();
    const [firstId, secondId] = requestIds();

    say(target, {
      type: "capture",
      id: defined(secondId),
      image: png("second"),
    });
    say(target, { type: "capture", id: defined(firstId), image: png("first") });

    expect(await (await first).text()).toBe("first");
    expect(await (await second).text()).toBe("second");
  });

  it("rejects with the reason the preview gave, and with the preview's own windows only (fails when another window's answer settles a capture)", async () => {
    say(target, { type: "ready" });
    const capture = bridge.capture();
    const [id] = requestIds();

    say(window, { type: "capture", id: defined(id), image: png("stranger") });
    say(target, {
      type: "capture",
      id: defined(id),
      error: "The page is still loading",
    });

    await expect(capture).rejects.toThrow("The page is still loading");
  });

  it("settles on an image Blob alone: a string, a JSON object or a Blob of another type in its place is no answer (fails when a data URL or a file that is no image is handed on as the capture)", async () => {
    say(target, { type: "ready" });
    const capture = bridge.capture();
    const [id] = requestIds();

    say(target, {
      type: "capture",
      id: defined(id),
      image: "data:image/webp;base64,AAAA",
    });
    say(target, {
      type: "capture",
      id: defined(id),
      image: new Blob(["<html>"], { type: "text/html" }),
    });
    say(target, { type: "capture", id: defined(id), image: png("image") });

    expect(await (await capture).text()).toBe("image");
  });

  it("rejects a capture asked before the preview said ready, without posting it (fails when the request is posted to a document that is not listening)", async () => {
    await expect(bridge.capture()).rejects.toThrow("not ready");
    expect(requestIds()).toEqual([]);
  });

  it("rejects the captures still waiting when the frame is replaced by another document (fails when a capture of a gone page waits forever)", async () => {
    say(target, { type: "ready" });
    const capture = bridge.capture();

    frame.value = frameOf();
    await nextTick();

    await expect(capture).rejects.toThrow("replaced");
  });

  it("rejects a capture the preview never answers (fails when a silent preview holds the capture for good)", async () => {
    vi.useFakeTimers();
    say(target, { type: "ready" });
    const capture = bridge.capture();
    const outcome = expect(capture).rejects.toThrow("did not answer");

    await vi.advanceTimersByTimeAsync(CAPTURE_TIMEOUT_MS);

    await outcome;
  });
});
