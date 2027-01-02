import { onBeforeUnmount, onMounted, ref, type Ref } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { customerHtml } from "../../customer-file/customerHtml";
import type { FeedPayload } from "../../../../../dms-core/app/entries/utils/realtimeFeeds";
import type { CustomerFileData } from "../../customer-file/customerFile";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import {
  type CustomerLive,
  LIVE_MESSAGE,
  type LiveCursor,
  type LiveCursors,
  type LiveFeedback,
  type LiveList,
  parseConversation,
  parseLiveRequest,
} from "../../customer-file/customerLive";
import { stagingTexts } from "../../customer-file/customerTexts";
import {
  customerFileOf,
  isStagingFeedback,
  keepSaved,
  liveOf,
  type SavedList,
  savedListOf,
  savedOf,
  savedAtOf,
  type StagingMockup,
  stagingEndpoint,
  stagingSaves,
  type StagingVersionView,
  takeOwnChanges,
} from "../../customer-file/customerStaging";
import { readAsDataUrl } from "../block-preview/previewCaptureAssets";
import { detach } from "../detach";
import { useStagingLive } from "./useStagingLive";

/** How long the Studio waits after the member's last keystroke before it saves what they wrote. */
const SAVE_DELAY = 500;

const DIGEST = /^[0-9a-f]{40}$/;

/**
 * The saves of the member's own words on the mockup `name`: each list the
 * file hands whole as it changes saves a moment after the member's last
 * keystroke, entry by entry, or at once on `flush`; `handAgain` saves again
 * what the file last handed, once a lost connection comes back.
 */
function useStagingSaves(name: string) {
  const { $authFetch } = useAuthFetch();
  const { presentError } = useApiErrorPresenter();
  let saved: Record<LiveList, SavedList> | undefined;
  const pending = new Map<LiveList, SavedList>();
  const handed = new Map<LiveList, SavedList>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving = Promise.resolve();

  async function saveList(list: LiveList, next: SavedList): Promise<void> {
    const kept = saved?.[list];
    if (!kept) return;
    for (const save of stagingSaves(kept, next)) {
      try {
        const answer = await $authFetch<JsonValue>(
          stagingEndpoint(name, save.path),
          { method: save.method, ...(save.body && { body: save.body }) },
        );
        keepSaved(kept, save.key, next.get(save.key), savedAtOf(answer));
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

  return {
    flush,
    start(started: CustomerLive): void {
      saved = savedOf(started);
    },
    hand(list: LiveList, entries: readonly JsonValue[]): void {
      const next = savedListOf(list, entries);
      handed.set(list, next);
      pending.set(list, next);
      clearTimeout(timer);
      timer = setTimeout(() => detach(flush()), SAVE_DELAY);
    },
    handAgain(): void {
      for (const [list, next] of handed) pending.set(list, next);
      detach(flush());
    },
    /** What of the member's own words `live`, read at `readAt`, changed, taken in so handing it back saves nothing; undefined before the start. */
    ownChanges(live: CustomerLive, readAt?: string) {
      return saved && takeOwnChanges(saved, live, readAt);
    },
  };
}

/** The answers to what the file shown live asks of the mockup `name`: the data URL of an image it shows, and what an older version it picked shows. */
function useStagingAnswers(name: string) {
  const { $authFetch } = useAuthFetch();
  const { presentError } = useApiErrorPresenter();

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

  return { sendImage, sendVersion };
}

/**
 * The mockup `name` on the staging, shown live in `frame` as a customer
 * file worded in the member's language: once mounted, it reads what the
 * staging shows of it and what the members wrote on it, and `html` turns
 * into the customer file that starts with them. The file
 * asks for each image it shows, which this answers with its data URL, and
 * hands each list of the member's own words whole as it changes, which this
 * saves a moment after their last keystroke, entry by entry, and at once when
 * the page is left. Once the file is ready, it shows the file what the
 * members write as a reload would, and the cursors of the other members on
 * the version the member looks at, and passes on where the member points;
 * once a lost connection comes back, it saves again what the file last
 * handed and did not save. `isFailed` turns true when the file cannot be read.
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
  const saves = useStagingSaves(name);
  const { sendImage, sendVersion } = useStagingAnswers(name);
  let data: CustomerFileData | undefined;
  let isReady = false;
  let cursors: LiveCursor[] = [];
  let feedback: FeedPayload | undefined;

  const tellFile = (message: LiveCursors | LiveFeedback<object>) => {
    if (isReady) frame.value?.contentWindow?.postMessage(message, "*");
  };

  function showFeedback(): void {
    if (!isReady || !data || !feedback) return;
    const sent = feedback;
    const conversations = Array.isArray(sent.conversations)
      ? sent.conversations.flatMap((entry) => parseConversation(entry) ?? [])
      : [];
    const rows = Array.isArray(sent.feedback)
      ? sent.feedback.filter(isStagingFeedback)
      : [];
    const live = liveOf(rows, { ...data, conversations });
    const own = saves.ownChanges(
      live,
      isString(sent.readAt) ? sent.readAt : undefined,
    );
    if (!own) return;
    feedback = undefined;
    data.conversations = conversations;
    tellFile({
      type: LIVE_MESSAGE,
      kind: "feedback",
      conversations,
      others: live.others,
      own,
    });
  }

  const live = useStagingLive(name, {
    onCursors: (next) => {
      cursors = next;
      tellFile({ type: LIVE_MESSAGE, kind: "cursors", cursors });
    },
    onFeedback: (next) => {
      feedback = next;
      showFeedback();
    },
    onReconnect: () => saves.handAgain(),
  });

  async function load(): Promise<void> {
    try {
      const [{ file, feedback: written }, viewer] = await Promise.all([
        $authFetch<StagingMockup>(stagingEndpoint(name)),
        import("virtual:dms-customer-file"),
      ]);
      data = customerFileOf(file, {
        texts: stagingTexts(t),
        locale: locale.value,
        dateOf,
      });
      const started = liveOf(written, data);
      saves.start(started);
      title.value = data.title;
      html.value = customerHtml(data, new Map(), viewer.default, started);
      live.start(file.version);
    } catch (error) {
      isFailed.value = true;
      presentError(error, { fallbackKey: "dms.mockup.staging.load_failed" });
    }
  }

  function onMessage(event: MessageEvent<JsonValue>): void {
    const target = frame.value?.contentWindow;
    if (!target || event.source !== target) return;
    const request = parseLiveRequest(event.data);
    if (request?.kind === "image") detach(sendImage(request.key, target));
    if (request?.kind === "version") {
      detach(sendVersion(request.number, target));
    }
    if (request?.kind === "save") saves.hand(request.list, request.entries);
    if (request?.kind === "cursor") live.point(request.place);
    if (request?.kind === "ready") {
      isReady = true;
      tellFile({ type: LIVE_MESSAGE, kind: "cursors", cursors });
      showFeedback();
    }
  }

  const flushNow = () => detach(saves.flush());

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
