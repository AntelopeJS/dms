import {
  computed,
  type ComputedRef,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from "vue";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import type { useForm } from "../../../composables/form/useForm";

const REALTIME_PRESENCE_FLAG = "_presence=1";
const REALTIME_ACQUIRE_PATH = "/api/realtime/acquire";
const REALTIME_RELEASE_PATH = "/api/realtime/release";
export const REALTIME_PRESENCE_TOPIC_PREFIX = "tableview:presence:";
export const REALTIME_ROW_TOPIC_PREFIX = "tableview:row:";
const REALTIME_GET_SEGMENT = "/get";
const REALTIME_EVENT_UPDATED = "updated";

interface RealtimeFormContext {
  location: string;
  rowId: string;
  presenceTopic: string;
  rowTopic: string;
}

interface RowEvent {
  type: string;
  payload?: { ids?: string[] | null } | null;
  actorId?: string | null;
}

const isNullish = (value: unknown): value is null | undefined =>
  value === undefined || value === null;

const isRowEventPayload = (value: unknown): value is RowEvent["payload"] =>
  isNullish(value) ||
  (isObject(value) &&
    (isNullish(value.ids) ||
      (Array.isArray(value.ids) && value.ids.every(isString))));

/** Whether a realtime event has the fields a row topic's events carry. */
export const isRowEvent = (event: unknown): event is RowEvent =>
  isObject(event) &&
  event !== null &&
  isString(event.type) &&
  isRowEventPayload(event.payload) &&
  (isNullish(event.actorId) || isString(event.actorId));

interface FormRealtimeSource extends Pick<
  ReturnType<typeof useForm>,
  "resolvedFetchUrl" | "state" | "fetchData" | "submitSucceeded"
> {
  /** Puts back the values last read, which are then the saved ones. */
  discardChanges: () => void;
}

const parseRealtimeContext = (
  fetchUrl: string | undefined,
): RealtimeFormContext | null => {
  if (!fetchUrl || !fetchUrl.includes(REALTIME_PRESENCE_FLAG)) return null;
  const url = new URL(fetchUrl, "http://placeholder");
  const idx = url.pathname.lastIndexOf(REALTIME_GET_SEGMENT);
  if (idx === -1) return null;
  const location = url.pathname.slice(0, idx);
  const rowId = url.searchParams.get("id");
  if (!location || !rowId) return null;
  return {
    location,
    rowId,
    presenceTopic: `${REALTIME_PRESENCE_TOPIC_PREFIX}${location}`,
    rowTopic: `${REALTIME_ROW_TOPIC_PREFIX}${location}`,
  };
};

/** The row each mounted form of this tab edits: the last form on a row releases it. */
const openRows = new Set<ComputedRef<RealtimeFormContext | null>>();

/** Presence acquisition, concurrent updates and close-time release for Form.vue. */
export function formComponentRealtime(source: FormRealtimeSource) {
  const realtimeContext = computed(() =>
    parseRealtimeContext(source.resolvedFetchUrl.value),
  );
  const showConcurrentEditBanner = ref(false);
  const { user: realtimeUser } = useDmsUserSession();
  const { $authFetch } = useAuthFetch();
  const pageRealtime = useUserRealtime();
  const acquired = ref<{
    sessionId: string;
    pageId: string;
    topic: string;
    key: string;
  } | null>(null);
  let isClosed = false;

  const releaseAcquired = async () => {
    const captured = acquired.value;
    if (!captured) return;
    const isOpenElsewhere = [...openRows].some(
      ({ value: row }) =>
        row?.presenceTopic === captured.topic && row.rowId === captured.key,
    );
    if (isOpenElsewhere) return;
    try {
      await $authFetch(REALTIME_RELEASE_PATH, {
        method: "POST",
        body: {
          pageId: captured.pageId,
          topic: captured.topic,
          key: captured.key,
        },
      });
    } catch (error) {
      console.warn("[Form] release on close failed", error);
    }
  };

  watch(
    () =>
      [
        pageRealtime.sessionId.value,
        pageRealtime.pageId.value,
        realtimeContext.value,
      ] as const,
    async ([sessionId, pageId, ctx]) => {
      if (!sessionId || !pageId || !ctx) return;
      if (
        acquired.value &&
        acquired.value.sessionId === sessionId &&
        acquired.value.topic === ctx.presenceTopic &&
        acquired.value.key === ctx.rowId
      ) {
        return;
      }
      try {
        await $authFetch(REALTIME_ACQUIRE_PATH, {
          method: "POST",
          body: { pageId, topic: ctx.presenceTopic, key: ctx.rowId },
        });
        acquired.value = {
          sessionId,
          pageId,
          topic: ctx.presenceTopic,
          key: ctx.rowId,
        };
      } catch (error) {
        console.warn("[Form] acquire failed", error);
        return;
      }
      if (isClosed) await releaseAcquired();
    },
    { immediate: true },
  );

  useRealtimeTopic(
    () => realtimeContext.value?.rowTopic,
    (event) => {
      const ctx = realtimeContext.value;
      if (!ctx) return;
      if (!isRowEvent(event)) return;
      if (event.type !== REALTIME_EVENT_UPDATED) return;
      if (!event.payload?.ids?.includes(ctx.rowId)) return;
      if (event.actorId === realtimeUser.value?._id) return;
      showConcurrentEditBanner.value = true;
    },
  );

  const handleDiscardAndRefresh = async () => {
    const fresh = await source.fetchData();
    if (fresh && Object.keys(fresh).length > 0) {
      Object.assign(source.state.value, fresh);
    }
    source.discardChanges();
    showConcurrentEditBanner.value = false;
  };

  const handleKeepEditing = () => {
    showConcurrentEditBanner.value = false;
  };

  onMounted(() => openRows.add(realtimeContext));
  onUnmounted(async () => {
    isClosed = true;
    openRows.delete(realtimeContext);
    if (!source.submitSucceeded.value) await releaseAcquired();
  });

  return {
    showConcurrentEditBanner,
    handleDiscardAndRefresh,
    handleKeepEditing,
  };
}
