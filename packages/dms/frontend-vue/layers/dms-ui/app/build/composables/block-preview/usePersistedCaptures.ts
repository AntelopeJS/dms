import { onBeforeUnmount, onMounted, ref } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import type { PreviewBlockRect } from "../../utils/blockPreviewMessages";
import {
  MOCKUP_PAGE_CAPTURES_SUFFIX,
  mockupEndpoint,
} from "../../utils/mockup";
import {
  hasSeededCaptures,
  isCapturePersisted,
  markCapturePersisted,
  parseSeededCaptures,
  seedPageCaptures,
} from "../../utils/mockupCaptures";

/** How many bytes of an image are turned into characters at a time, so a large image does not exhaust the arguments of one call. */
const BASE64_CHUNK_BYTES = 0x8000;

/** `image` as a data URL of its own type. */
async function dataUrlOf(image: Blob): Promise<string> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = "";
  for (let start = 0; start < bytes.length; start += BASE64_CHUNK_BYTES) {
    binary += String.fromCharCode(
      ...bytes.subarray(start, start + BASE64_CHUNK_BYTES),
    );
  }
  return `data:${image.type};base64,${btoa(binary)}`;
}

/** How long the Overview waits for the server's captures before it draws what it lacks live: a slow server must not keep every page blank. */
const SEED_TIMEOUT_MS = 8_000;

/** How many times an image is sent, over the captures that follow it, before it is dropped: a server that refuses it for good would be asked for it again at every capture. */
const MAX_ATTEMPTS = 3;

/** An image of a page, waiting to be kept on the server. */
interface Upload {
  key: string;
  image: Blob;
  height?: number;
  blocks?: PreviewBlockRect[];
  attempts: number;
}

/**
 * The captures of a mockup's pages on the server, which a browser that never
 * drew the mockup reads instead of drawing every page live. Reading them is
 * one request, made in the browser when the viewer is mounted, never during
 * a server render, once per session: what it answers is kept in the capture store beside what this browser captured,
 * which it never replaces. {@link PersistedCaptures.isSettled} turns true once
 * the answer came, or failed, or {@link SEED_TIMEOUT_MS} passed, so the
 * Overview draws live only the pages the server had no capture of.
 *
 * Each image the Overview captures is sent once, a page at a time, in the
 * background: a failed send is tried again when the next image is sent, at
 * most {@link MAX_ATTEMPTS} times, and none holds up the canvas. A send
 * outlives the Overview.
 */
export function usePersistedCaptures(name: string) {
  const { $authFetch } = useAuthFetch();
  const isSettled = ref(hasSeededCaptures(name));
  const waiting = new Map<string, Upload>();
  let isSending = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function settle(): void {
    clearTimeout(timeout);
    isSettled.value = true;
  }

  onMounted(() => {
    if (isSettled.value) return;
    timeout = setTimeout(settle, SEED_TIMEOUT_MS);
    $authFetch<JsonValue>(mockupEndpoint(name, MOCKUP_PAGE_CAPTURES_SUFFIX))
      .then((answer) => seedPageCaptures(name, parseSeededCaptures(answer)))
      .catch(() => undefined)
      .finally(settle);
  });
  onBeforeUnmount(() => clearTimeout(timeout));

  async function put(
    page: string,
    { key, image, height, blocks }: Upload,
  ): Promise<boolean> {
    try {
      await $authFetch(
        mockupEndpoint(
          name,
          `${MOCKUP_PAGE_CAPTURES_SUFFIX}/${encodeURIComponent(page)}`,
        ),
        {
          method: "PUT",
          body: {
            key,
            ...(height !== undefined && { height }),
            ...(blocks && { blocks }),
            image: await dataUrlOf(image),
          },
        },
      );
      markCapturePersisted(name, page, key);
      return true;
    } catch {
      return false;
    }
  }

  async function drain(): Promise<void> {
    if (isSending) return;
    isSending = true;
    try {
      let pass = [...waiting];
      while (pass.length > 0) {
        for (const [page, upload] of pass) {
          if (waiting.get(page) !== upload) continue;
          const isKept = await put(page, upload);
          upload.attempts += 1;
          if (waiting.get(page) !== upload) continue;
          if (isKept || upload.attempts >= MAX_ATTEMPTS) waiting.delete(page);
        }
        pass = [...waiting].filter(([, upload]) => upload.attempts === 0);
      }
    } finally {
      isSending = false;
    }
  }

  return {
    /** Whether the server's captures were read, or could not be, or took too long. */
    isSettled,
    /**
     * Sends the capture of `page`, unless the server holds it. It replaces
     * the one of that page still waiting, and has every waiting one tried
     * again.
     */
    send: (
      page: string,
      key: string,
      image: Blob,
      drawn: { height?: number; blocks?: PreviewBlockRect[] },
    ): void => {
      if (isCapturePersisted(name, page, key)) return;
      waiting.set(page, { key, image, ...drawn, attempts: 0 });
      drain().catch(() => undefined);
    },
  };
}

/** What a browser's session keeps of the server's captures. */
export type PersistedCaptures = ReturnType<typeof usePersistedCaptures>;
