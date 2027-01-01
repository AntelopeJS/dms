import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { customerHtml } from "../../customer-file/customerHtml";
import {
  LIVE_MESSAGE,
  type LiveList,
  parseLiveRequest,
} from "../../customer-file/customerLive";
import { stagingTexts } from "../../customer-file/customerTexts";
import {
  customerFileOf,
  liveOf,
  type SavedList,
  savedListOf,
  savedOf,
  type StagingMockup,
  stagingEndpoint,
  stagingSaves,
  type StagingVersionView,
} from "../../customer-file/customerStaging";
import { readAsDataUrl } from "../block-preview/previewCaptureAssets";
import { detach } from "../detach";

/** How long the Studio waits after the member's last keystroke before it saves what they wrote. */
const SAVE_DELAY = 500;

const DIGEST = /^[0-9a-f]{40}$/;

/**
 * The mockup `name` on the staging, shown live in `frame` as a customer
 * file worded in the member's language: once mounted, it reads what the
 * staging shows of it and what the members wrote on it, and `html` turns
 * into the customer file that starts with them. The file
 * asks for each image it shows, which this answers with its data URL, and
 * hands each list of the member's own words whole as it changes, which this
 * saves a moment after their last keystroke, entry by entry, and at once when
 * the page is left. `isFailed` turns true when the file cannot be read.
 */
export function useStagingFile(
  name: string,
  frame: Readonly<Ref<HTMLIFrameElement | null | undefined>>,
) {
  const { $authFetch } = useAuthFetch();
  const { presentError } = useApiErrorPresenter();
  const { t, locale } = useI18n();
  const dateOf = (at: string) =>
    new Date(at).toLocaleDateString(locale.value, { dateStyle: "long" });
  const title = ref<string>();
  const html = ref<string>();
  const isFailed = ref(false);
  let saved: Record<LiveList, SavedList> | undefined;
  const pending = new Map<LiveList, SavedList>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving = Promise.resolve();

  async function load(): Promise<void> {
    try {
      const [{ file, feedback }, viewer] = await Promise.all([
        $authFetch<StagingMockup>(stagingEndpoint(name)),
        import("virtual:dms-customer-file"),
      ]);
      const data = customerFileOf(file, {
        texts: stagingTexts(t),
        locale: locale.value,
        dateOf,
      });
      const live = liveOf(feedback, data);
      saved = savedOf(live);
      title.value = data.title;
      html.value = customerHtml(data, new Map(), viewer.default, live);
    } catch (error) {
      isFailed.value = true;
      presentError(error, { fallbackKey: "dms.mockup.staging.load_failed" });
    }
  }

  async function sendImage(key: string, target: Window): Promise<void> {
    if (!DIGEST.test(key)) return;
    const blob = await $authFetch<Blob, "blob">(
      stagingEndpoint(name, `/images/${key}`),
      { responseType: "blob" },
    ).catch(() => undefined);
    if (!blob) return;
    const url = await readAsDataUrl(blob);
    target.postMessage({ type: LIVE_MESSAGE, kind: "image", key, url }, "*");
  }

  async function sendVersion(number: number, target: Window): Promise<void> {
    try {
      const { version } = await $authFetch<{ version: StagingVersionView }>(
        stagingEndpoint(name, `/versions/${number}`),
      );
      const { title, pages, diagram, spaces, flows } = version;
      const view = { title, pages, diagram, spaces, flows };
      target.postMessage(
        { type: LIVE_MESSAGE, kind: "version", number, view },
        "*",
      );
    } catch (error) {
      presentError(error, { fallbackKey: "dms.mockup.staging.load_failed" });
    }
  }

  async function saveList(list: LiveList, next: SavedList): Promise<void> {
    const kept = saved?.[list];
    if (!kept) return;
    for (const save of stagingSaves(kept, next)) {
      try {
        await $authFetch(stagingEndpoint(name, save.path), {
          method: save.method,
          ...(save.body && { body: save.body }),
        });
        const entry = next.get(save.key);
        if (entry) kept.set(save.key, entry);
        else kept.delete(save.key);
      } catch (error) {
        presentError(error, { fallbackKey: "dms.mockup.staging.save_failed" });
      }
    }
  }

  function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    const lists = [...pending];
    pending.clear();
    saving = saving.then(async () => {
      for (const [list, next] of lists) await saveList(list, next);
    });
    return saving;
  }

  function onMessage(event: MessageEvent<JsonValue>): void {
    const target = frame.value?.contentWindow;
    if (!target || event.source !== target) return;
    const request = parseLiveRequest(event.data);
    if (request?.kind === "image") detach(sendImage(request.key, target));
    if (request?.kind === "version") {
      detach(sendVersion(request.number, target));
    }
    if (request?.kind === "save") {
      pending.set(request.list, savedListOf(request.list, request.entries));
      clearTimeout(timer);
      timer = setTimeout(() => detach(flush()), SAVE_DELAY);
    }
  }

  const flushNow = () => detach(flush());

  onMounted(() => {
    addEventListener("message", onMessage);
    addEventListener("pagehide", flushNow);
    detach(load());
  });
  onBeforeUnmount(() => {
    removeEventListener("message", onMessage);
    removeEventListener("pagehide", flushNow);
    flushNow();
  });

  return { title, html, isFailed };
}
