import { reactive, shallowReactive } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import type { CustomerVersionView } from "../customerFile";
import {
  LIVE_MESSAGE,
  type LiveRequest,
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

addEventListener("message", (event: MessageEvent<JsonValue>) => {
  if (event.source !== globalThis.parent) return;
  const image = parseLiveImage(event.data);
  if (image) liveUrls.set(image.key, image.url);
  const version = parseLiveVersion(event.data);
  if (version) liveViews.set(version.number, version.view);
});
