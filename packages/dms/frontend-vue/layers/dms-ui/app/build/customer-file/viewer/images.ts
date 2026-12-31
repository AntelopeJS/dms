import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  type SetupContext,
} from "vue";
import { type CustomerImage, IMAGE_ID_PREFIX } from "../customerFile";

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

/** The data URL of the image `key`, read from its element the first time it is shown. */
function urlOf(key: CustomerImage): string | undefined {
  const known = urls.get(key);
  if (known !== undefined) return known;
  const url = document.getElementById(`${IMAGE_ID_PREFIX}${key}`)?.textContent;
  if (url) urls.set(key, url);
  return url ?? undefined;
}

const seen = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

/** Calls `onSeen` once `element` comes near the screen; at once in a browser that cannot tell. */
function whenNear(element: Element, onSeen: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    onSeen();
    return () => undefined;
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        seen.get(entry.target)?.();
        observer?.unobserve(entry.target);
        seen.delete(entry.target);
      }
    },
    { rootMargin: `${AHEAD_PX}px` },
  );
  seen.set(element, onSeen);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    seen.delete(element);
  };
}

interface ImageProps {
  image: CustomerImage;
  alt: string;
  /** Loads it at once: the page open, which is on the screen. */
  isEager?: boolean;
}

/**
 * An image of the file, read and decoded only once it comes near the screen:
 * a file of hundreds of pages and several versions opens without reading
 * them, and a pan or a version picked reads only what it shows.
 */
export const FileImage = defineComponent(
  (props: ImageProps, { attrs }: SetupContext) => {
    const box = ref<HTMLElement>();
    const isNear = ref(props.isEager === true);
    let stop = (): void => undefined;
    onMounted(() => {
      if (!isNear.value && box.value) {
        stop = whenNear(box.value, () => {
          isNear.value = true;
        });
      }
    });
    onBeforeUnmount(() => stop());
    return () => {
      const url = isNear.value && isRead.value ? urlOf(props.image) : undefined;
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
    },
  },
);
