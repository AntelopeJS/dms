import {
  onScopeDispose,
  reactive,
  shallowReactive,
  shallowRef,
  watch,
} from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { OVERVIEW_FRAME_WIDTH } from "../../utils/mockupOverview";
import type { CustomerVersionView } from "../customerFile";
import {
  LIVE_MESSAGE,
  type LiveCursor,
  type LiveFeedback,
  type LivePlace,
  type LiveRequest,
  parseLiveCursors,
  parseLiveFeedback,
  parseLiveImage,
  parseLiveVersion,
} from "../customerLive";

/** Sends `request` to the Studio the file is shown in. */
export function tellStudio(request: LiveRequest): void {
  if (globalThis.parent !== globalThis.window) {
    globalThis.parent.postMessage(request, "*");
  }
}

const liveUrls = reactive(new Map<string, string>());
const asked = new Set<string>();

/**
 * The data URL of the image `key` of a live file, which the Studio sends once
 * it is asked; undefined until it came. Reading it tracks it, so an image
 * shows once its URL comes.
 */
export function liveImage(key: string): string | undefined {
  const url = liveUrls.get(key);
  if (url === undefined && !asked.has(key)) {
    asked.add(key);
    tellStudio({ type: LIVE_MESSAGE, kind: "image", key });
  }
  return url;
}

const liveViews = shallowReactive(new Map<number, CustomerVersionView>());
const askedVersions = new Set<number>();

/**
 * What the older version `number` of a live file shows, from its own view,
 * which the Studio sends once it is asked; undefined until it came. Reading
 * it tracks it, so the version shows once it comes.
 */
export function liveVersion(number: number): CustomerVersionView | undefined {
  const view = liveViews.get(number);
  if (view === undefined && !askedVersions.has(number)) {
    askedVersions.add(number);
    tellStudio({ type: LIVE_MESSAGE, kind: "version", number });
  }
  return view;
}

/** The other members' cursors on the version the file shows, as the Studio last sent them. */
export const liveCursors = shallowRef<readonly LiveCursor[]>([]);

const feedbackHandlers = new Set<(feedback: LiveFeedback) => void>();

/** Calls `handler` with what the members wrote each time the Studio sends it, until the returned function is called. */
export function onLiveFeedback(
  handler: (feedback: LiveFeedback) => void,
): () => void {
  feedbackHandlers.add(handler);
  return () => feedbackHandlers.delete(handler);
}

addEventListener("message", (event: MessageEvent<JsonValue>) => {
  if (event.source !== globalThis.parent) return;
  const image = parseLiveImage(event.data);
  if (image) liveUrls.set(image.key, image.url);
  const version = parseLiveVersion(event.data);
  if (version) liveViews.set(version.number, version.view);
  const cursors = parseLiveCursors(event.data);
  if (cursors) liveCursors.value = cursors.cursors;
  const feedback = parseLiveFeedback(event.data);
  if (feedback) for (const handler of feedbackHandlers) handler(feedback);
});

/** The elements that draw a page at the desktop width's scale, each naming its page: the page open, and a page of the diagram or of a flow. */
const SURFACE = "[data-sheet], .cf-frame[data-page], .cf-step[data-page]";

/** Where `event` points on the version `version`: the page under it and the place on that page, or nowhere. */
function placeOf(event: PointerEvent, version: number): LivePlace {
  const surface =
    event.target instanceof Element ? event.target.closest(SURFACE) : null;
  const page =
    surface?.getAttribute("data-sheet") ?? surface?.getAttribute("data-page");
  const box = surface?.getBoundingClientRect();
  if (!page || !box?.width) return { version };
  const scale = OVERVIEW_FRAME_WIDTH / box.width;
  const x = Math.round((event.clientX - box.left) * scale);
  const y = Math.round((event.clientY - box.top) * scale);
  const isOn = x >= 0 && x <= OVERVIEW_FRAME_WIDTH && y >= 0;
  return isOn && y <= box.height * scale
    ? { version, page, x, y }
    : { version };
}

/**
 * Tells the Studio the file is ready for the other members' words and
 * cursors, then where the member points on the version `version` says, once
 * a frame at most, and nowhere once the pointer leaves the file.
 */
export function followPointer(version: () => number): void {
  let pointed: PointerEvent | undefined;
  let frame = 0;
  let told = "";
  const tell = (place: LivePlace) => {
    const said = JSON.stringify(place);
    if (said === told) return;
    told = said;
    tellStudio({ type: LIVE_MESSAGE, kind: "cursor", place });
  };
  const onMove = (event: PointerEvent) => {
    pointed = event;
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      if (pointed) tell(placeOf(pointed, version()));
    });
  };
  const onLeave = () => {
    pointed = undefined;
    tell({ version: version() });
  };
  addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  addEventListener("blur", onLeave);
  watch(version, onLeave);
  onScopeDispose(() => {
    cancelAnimationFrame(frame);
    removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    removeEventListener("blur", onLeave);
  });
  tellStudio({ type: LIVE_MESSAGE, kind: "ready" });
}
