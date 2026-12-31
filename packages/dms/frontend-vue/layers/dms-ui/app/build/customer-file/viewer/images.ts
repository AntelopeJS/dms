import {
  defineComponent,
  h,
  inject,
  type InjectionKey,
  onBeforeUnmount,
  onMounted,
  type Ref,
  ref,
  type SetupContext,
  watch,
} from "vue";
import { type CustomerImage, IMAGE_ID_PREFIX } from "../customerFile";
import { liveImage } from "./live";

/** How far outside the screen an image starts to load, so a pan rarely shows one blank. */
const AHEAD_PX = 400;

/** Whether the whole file is read: its images sit after the viewer, so they exist only then. */
const isRead = ref(document.readyState !== "loading");
if (!isRead.value) {
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      isRead.value = true;
    },
    { once: true },
  );
}

const urls = new Map<CustomerImage, string>();

/** The data URL of the image `key`, read from its element the first time it is shown; a file shown live on the staging Studio, which holds none, asks the Studio for it. */
function urlOf(key: CustomerImage): string | undefined {
  const known = urls.get(key);
  if (known !== undefined) return known;
  const url = document.getElementById(`${IMAGE_ID_PREFIX}${key}`)?.textContent;
  if (!url) return liveImage(key);
  urls.set(key, url);
  return url;
}

const seen = new WeakMap<Element, () => void>();
const observers = new WeakMap<Element, IntersectionObserver>();
let pageObserver: IntersectionObserver | undefined;

/**
 * The element whose box an image counts as the screen. A canvas that clips
 * what it draws provides its own, so a page just past its edge counts as
 * near: watched against the whole window, nothing past that edge would be.
 */
export const IMAGE_SCREEN: InjectionKey<
  Readonly<Ref<HTMLElement | undefined>>
> = Symbol("customer-file-image-screen");

function observerOf(screen: Element | null): IntersectionObserver {
  const known = screen ? observers.get(screen) : pageObserver;
  if (known) return known;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        seen.get(entry.target)?.();
        observer.unobserve(entry.target);
        seen.delete(entry.target);
      }
    },
    { root: screen, rootMargin: `${AHEAD_PX}px` },
  );
  if (screen) observers.set(screen, observer);
  else pageObserver = observer;
  return observer;
}

/** Calls `onSeen` once `element` comes near `screen`, the page's when null; at once in a browser that cannot tell. */
function whenNear(
  element: Element,
  screen: Element | null,
  onSeen: () => void,
): () => void {
  if (typeof IntersectionObserver === "undefined") {
    onSeen();
    return () => undefined;
  }
  const observer = observerOf(screen);
  seen.set(element, onSeen);
  observer.observe(element);
  return () => {
    observer.unobserve(element);
    seen.delete(element);
  };
}

interface ImageProps {
  image: CustomerImage;
  alt: string;
  /** Loads it at once: the page open, which is on the screen. */
  isEager?: boolean;
  /** Waits while it is drawn too small to read, and drops its picture, and what it saw, once it is again. */
  isTooSmall?: boolean;
}

/**
 * An image of the file, read and decoded only once it comes near the screen
 * drawn large enough to read: a file of hundreds of pages and several
 * versions opens without reading them, its diagram zoomed out reads none,
 * and a pan, a zoom or a version picked reads only what it shows.
 */
export const FileImage = defineComponent(
  (props: ImageProps, { attrs }: SetupContext) => {
    const box = ref<HTMLElement>();
    const screen = inject(IMAGE_SCREEN, undefined);
    const isNear = ref(props.isEager === true);
    let stop = (): void => undefined;
    const watchNear = () => {
      stop();
      stop = () => undefined;
      if (props.isTooSmall && !props.isEager) isNear.value = false;
      if (isNear.value || props.isTooSmall || !box.value) return;
      stop = whenNear(box.value, screen?.value ?? null, () => {
        isNear.value = true;
      });
    };
    onMounted(watchNear);
    watch(() => props.isTooSmall, watchNear, { flush: "post" });
    onBeforeUnmount(() => stop());
    return () => {
      const url =
        isNear.value && isRead.value && !props.isTooSmall
          ? urlOf(props.image)
          : undefined;
      return url
        ? h("img", {
            ...attrs,
            src: url,
            alt: props.alt,
            draggable: false,
            decoding: "async",
          })
        : h("span", {
            ...attrs,
            ref: box,
            class: ["cf-image-wait", attrs.class],
          });
    };
  },
  {
    name: "FileImage",
    inheritAttrs: false,
    props: {
      image: { type: String, required: true },
      alt: { type: String, required: true },
      isEager: Boolean,
      isTooSmall: Boolean,
    },
  },
);
