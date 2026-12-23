import {
  onBeforeUnmount,
  onMounted,
  ref,
  type Ref,
  type ShallowRef,
  watch,
} from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import {
  parsePreviewOutboundMessage,
  previewCaptureRequestMessage,
  previewDismissMessage,
  previewHelloMessage,
  type PreviewBlockRect,
  type PreviewInboundMessage,
  type PreviewItemRect,
  type PreviewOutboundMessage,
  type PreviewRect,
  type PreviewOpenMessage,
  type PreviewZoomMessage,
} from "../../utils/blockPreviewMessages";
import type { PreviewAtom } from "../../utils/previewAtom";
import type { BlockItemAddress } from "../../utils/blockItems";
import type { MockupSectionEdit } from "../../utils/mockupSections";

interface PreviewFrameOptions {
  frame: Readonly<ShallowRef<HTMLIFrameElement | null>>;
  /** The preview mounted and can be handed a tree: also after it reloaded. */
  onReady: () => void;
  /** The preview drew the render that named this scope, whether it inspects or not, and the `renderId` that render carried. */
  onDrawn?: (scope: string, renderId?: number) => void;
  /** A block of the preview was picked, by its layout path, with the atom of the canvas the click landed on in it and the item of its static items it landed in, when it did. */
  onSelect: (path: string, atom?: PreviewAtom, item?: BlockItemAddress) => void;
  /** The preview's page header was picked. */
  onSelectHeader?: () => void;
  /** The preview's page was clicked on no block and not on its header. */
  onSelectPage?: () => void;
  /** Where each block, each static item of a list block, and the page's own content now sit, while inspecting. */
  onLayout?: (
    blocks: PreviewBlockRect[],
    renderId?: number,
    items?: PreviewItemRect[],
    content?: PreviewRect,
  ) => void;
  /** A block was double-clicked, on a text of it or not, while inspecting. */
  onOpen?: (message: PreviewOpenMessage) => void;
  /** An entry of the preview's sidebar, or a link to a page of the mockup, was picked: the page's id, and the row a link from a row passes. */
  onNavigate?: (id: string, record?: string) => void;
  /** The preview's workspace switcher picked a tenant, by its id. */
  onTenant?: (id: string) => void;
  /** The preview's Modules button, or its Back entry inside a module, was picked: the module store is wanted. */
  onModules?: () => void;
  /** Escape was pressed in the preview, and nothing of its page took it. */
  onEscape?: () => void;
  /** A click met a built block the preview draws read-only. */
  onFrozen?: () => void;
  /** The preview's sidebar changed its sections. */
  onSectionEdit?: (edit: MockupSectionEdit) => void;
  /** Ctrl or ⌘ and the wheel, or a pinch, turned over the preview. */
  onZoom?: (zoom: PreviewZoomMessage) => void;
}

/** The embedding side of `/dms-preview`'s `postMessage` protocol. */
export interface PreviewFrame {
  /** Content height the preview last reported, in CSS pixels. */
  height: Ref<number | undefined>;
  isReady: Ref<boolean>;
  /** Hands the preview a message; dropped until the preview is ready. */
  post: (message: PreviewInboundMessage) => void;
  /**
   * Has the preview draw its frame to an image, as it is now. It rejects when
   * the preview is not ready, fails to draw, is replaced or goes away, or
   * does not answer within {@link CAPTURE_TIMEOUT_MS}.
   */
  capture: () => Promise<Blob>;
}

/** How long a capture waits for the preview's answer: its page may still be loading data, which it waits for. */
export const CAPTURE_TIMEOUT_MS = 30_000;

/** A `capture` request waiting for its answer. */
interface PendingCapture {
  resolve: (image: Blob) => void;
  reject: (reason: Error) => void;
}

/**
 * Calls `dismiss` on every press in the page's document that lands outside
 * `frame`. The preview's own document never sees those, and a press on the
 * frame is the preview's own press replayed, which must not dismiss it.
 */
function useDismissOnOutsidePress(
  frame: Readonly<ShallowRef<HTMLIFrameElement | null>>,
  dismiss: () => void,
): void {
  const onPress = (event: Event) => {
    if (event.target !== frame.value) dismiss();
  };
  onMounted(() => window.addEventListener("pointerdown", onPress, true));
  onBeforeUnmount(() =>
    window.removeEventListener("pointerdown", onPress, true),
  );
}

/** Rejects every capture still waiting with `reason`, and forgets them. */
function settleCaptures(
  pending: Map<number, PendingCapture>,
  reason: Error,
): void {
  for (const capture of pending.values()) capture.reject(reason);
  pending.clear();
}

/** Waits for the answer to capture `id`, which `send` asks the preview for, or for {@link CAPTURE_TIMEOUT_MS}. */
function awaitCapture(
  pending: Map<number, PendingCapture>,
  id: number,
  send: () => void,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("The preview did not answer"));
    }, CAPTURE_TIMEOUT_MS);
    pending.set(id, {
      resolve: (image) => {
        clearTimeout(timer);
        resolve(image);
      },
      reject: (reason) => {
        clearTimeout(timer);
        reject(reason);
      },
    });
    send();
  });
}

/** Hands the capture its answer, the image or the preview's error. */
function answerCapture(
  pending: Map<number, PendingCapture>,
  message: Extract<PreviewOutboundMessage, { type: "capture" }>,
): void {
  const waiting = pending.get(message.id);
  pending.delete(message.id);
  if ("image" in message) waiting?.resolve(message.image);
  else waiting?.reject(new Error(message.error));
}

function greet(frame: HTMLIFrameElement | null | undefined): void {
  frame?.contentWindow?.postMessage(
    previewHelloMessage(),
    window.location.origin,
  );
}

/**
 * Talks to the preview iframe: posts it messages once it said `ready`, and
 * follows what it reports back. Only the frame's own window is listened to.
 * Once it listens, it greets the frame with `hello`, which a preview that
 * said `ready` before anyone listened answers with `ready` again. A new frame
 * element is a new document, so nothing is posted to it before it says
 * `ready` in turn. A press in the preview is replayed as a
 * `pointerdown` on the frame element, so the page's own listeners see it as
 * a press on the frame.
 */
export function usePreviewFrame(options: PreviewFrameOptions): PreviewFrame {
  const height = ref<number>();
  const isReady = ref(false);
  const pending = new Map<number, PendingCapture>();
  let lastCaptureId = 0;

  const handlers: Record<
    PreviewOutboundMessage["type"],
    (message: PreviewOutboundMessage) => void
  > = {
    ready: () => {
      isReady.value = true;
      options.onReady();
    },
    drawn: (message) => {
      if (message.type === "drawn") {
        options.onDrawn?.(message.scope, message.renderId);
      }
    },
    resize: (message) => {
      if (message.type === "resize") height.value = message.height;
    },
    error: () => {},
    capture: (message) => {
      if (message.type === "capture") answerCapture(pending, message);
    },
    select: (message) => {
      if (message.type === "select") {
        options.onSelect(message.path, message.atom, message.item);
      }
    },
    "select-header": () => options.onSelectHeader?.(),
    "select-page": () => options.onSelectPage?.(),
    layout: (message) => {
      if (message.type === "layout")
        options.onLayout?.(
          message.blocks,
          message.renderId,
          message.items,
          message.content,
        );
    },
    open: (message) => {
      if (message.type === "open") options.onOpen?.(message);
    },
    navigate: (message) => {
      if (message.type === "navigate") {
        options.onNavigate?.(message.id, message.record);
      }
    },
    tenant: (message) => {
      if (message.type === "tenant") options.onTenant?.(message.id);
    },
    modules: () => options.onModules?.(),
    escape: () => options.onEscape?.(),
    frozen: () => options.onFrozen?.(),
    "section-edit": (message) => {
      if (message.type === "section-edit")
        options.onSectionEdit?.(message.edit);
    },
    zoom: (message) => {
      if (message.type === "zoom") options.onZoom?.(message);
    },
    press: (message) => {
      if (message.type !== "press") return;
      options.frame.value?.dispatchEvent(
        new PointerEvent("pointerdown", { button: message.button }),
      );
    },
  };

  function onMessage(event: MessageEvent<JsonValue>): void {
    const target = options.frame.value?.contentWindow;
    if (!target || event.source !== target) return;
    const message = parsePreviewOutboundMessage(event.data);
    if (message) handlers[message.type](message);
  }

  watch(options.frame, () => {
    isReady.value = false;
    settleCaptures(pending, new Error("The preview was replaced"));
  });
  useDismissOnOutsidePress(options.frame, () => post(previewDismissMessage()));
  onMounted(() => {
    window.addEventListener("message", onMessage);
    greet(options.frame.value);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("message", onMessage);
    settleCaptures(pending, new Error("The preview is gone"));
  });

  function post(message: PreviewInboundMessage): void {
    if (!isReady.value) return;
    options.frame.value?.contentWindow?.postMessage(
      message,
      window.location.origin,
    );
  }

  return {
    height,
    isReady,
    post,
    capture: () => {
      if (!isReady.value) {
        return Promise.reject(new Error("The preview is not ready"));
      }
      lastCaptureId += 1;
      const id = lastCaptureId;
      return awaitCapture(pending, id, () =>
        post(previewCaptureRequestMessage(id)),
      );
    },
  };
}
