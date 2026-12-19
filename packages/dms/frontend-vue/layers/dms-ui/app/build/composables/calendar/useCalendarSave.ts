import { HttpMethod } from "#dms-core/app/types/http";
import { detach } from "../detach";
import { computed, ref, type ComputedRef, type Ref } from "vue";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import type {
  CalendarChange,
  CalendarChangeKind,
  CalendarEvent,
  CalendarSavedEvent,
  CalendarSaveRequest,
  CalendarSaveResponse,
} from "../../../types/calendar.generated";
import { resolveUrlVariables } from "../../utils/urlVariables";
import { useBlockSave } from "../block-save/useBlockSave";
import type { RefusedEdit } from "../block-save/saveTypes";
import { useRecurringScope } from "./useCalendarDetails";
import type {
  CalendarDetailsState,
  CalendarEdit,
  CalendarFormat,
  CalendarOccurrence,
  CalendarViewRange,
  CalendarRefusal,
  CalendarStagedSave,
  CalendarOptions,
  ResolvedCalendarOptions,
  ResolvedCalendarView,
} from "./calendarModel";
import {
  calendarEditKey,
  eventFields,
  inverseChange,
  mergeChanges,
  mergedKind,
  overlayEdits,
  previousOf,
} from "./calendarChanges";
import { mergePatch } from "./calendarPatch";
import { calendarNewId, completeChange } from "./calendarApply";
import { isFormOf } from "./calendarFormChanges";
import { occurrenceKey } from "./calendarRecurrence";
import { calendarSaveLine } from "./calendarSaveLines";
import { needsRefresh } from "./calendarData";
import type { CalendarDataSource } from "./useCalendarData";

export interface CalendarSaveSetup {
  raw: CalendarOptions;
  options: ComputedRef<ResolvedCalendarOptions>;
  routeParams: () => Record<string, string> | undefined;
  source: CalendarDataSource;
  range: ComputedRef<CalendarViewRange>;
  view: ComputedRef<ResolvedCalendarView>;
  /** The calendar's formats: the review words the day and the time of an edit with them. */
  format: CalendarFormat;
  /** The details open, whose form shows the refusal of its own change under a field. */
  details: Ref<CalendarDetailsState | null>;
}

const FORM_KINDS: ReadonlySet<CalendarChangeKind> = new Set([
  "create",
  "update",
]);

/** The refusal names a field of the open details form, and the form is of the change it refuses. */
function isShownByDetails(
  edit: RefusedEdit<CalendarEdit>,
  details: CalendarDetailsState | null,
): boolean {
  return (
    edit.field !== undefined &&
    FORM_KINDS.has(edit.change.kind) &&
    isFormOf(details, edit.change)
  );
}

function useSaveRequest(setup: CalendarSaveSetup) {
  const { raw } = setup;
  const { $authFetch } = useAuthFetch();
  const route = useDmsRoute();
  return async (
    request: Pick<CalendarSaveRequest, "force" | "overwrite"> & {
      changes: CalendarEdit[];
    },
  ): Promise<CalendarSaveResponse | null> => {
    const url = resolveUrlVariables(raw.source?.saveUrl, {
      routeParams: setup.routeParams(),
      routeQuery: route.query,
    });
    if (!url)
      throw new Error("The source.saveUrl holds a token with no value.");
    const body: CalendarSaveRequest = {
      ...request,
      changes: request.changes.map(({ base: _base, ...change }) => change),
      conflicts: raw.saving?.conflicts ?? "overwrite",
      from: setup.range.value.from,
      to: setup.range.value.to,
      view: setup.view.value.id,
    };
    return await $authFetch<CalendarSaveResponse>(url, {
      method: HttpMethod.post,
      body,
    });
  };
}

function mergeEdits(
  earlier: CalendarEdit | undefined,
  later: CalendarEdit,
  timeZone: string,
): CalendarEdit | null {
  if (!earlier) return later;
  const merged = mergeChanges(earlier, later, timeZone);
  const base = earlier.base ?? later.base;
  return merged && (base ? { ...merged, base } : merged);
}

function withAnsweredRevision(
  change: CalendarEdit,
  response: Partial<CalendarSaveResponse>,
): CalendarEdit {
  const answered = response.events?.find((event) => event.id === change.id);
  return answered?.revision === undefined
    ? change
    : { ...change, revision: answered.revision };
}

function localIdOf(written: CalendarEdit): string | undefined {
  if (written.tempId) return written.tempId;
  if (written.scope === "occurrence" && written.id && written.occurrence)
    return occurrenceKey(written.id, written.occurrence);
  return undefined;
}

function answeredEvent(
  written: CalendarEdit,
  response: Partial<CalendarSaveResponse>,
): CalendarSavedEvent | undefined {
  const events = response.events ?? [];
  if (written.tempId)
    return events.find((event) => event.tempId === written.tempId);
  const detached = events.filter(
    (event) => event.id !== written.id && !event.tempId,
  );
  return detached.length === 1 ? detached[0] : undefined;
}

function detachedAgain(
  queued: CalendarEdit,
  written: CalendarEdit,
): CalendarEdit {
  const occurrence = {
    id: written.id,
    occurrence: written.occurrence,
    scope: "occurrence" as const,
  };
  if (queued.kind === "delete") return { ...queued, ...occurrence };
  return {
    ...queued,
    ...occurrence,
    kind: mergedKind(written, queued),
    patch: mergePatch(written.patch, queued.patch),
    previous: mergePatch(queued.previous, written.previous),
  };
}

function readdress(
  queued: CalendarEdit,
  written: CalendarEdit,
  response: Partial<CalendarSaveResponse>,
): CalendarEdit | null {
  const localId = localIdOf(written);
  if (localId === undefined || queued.id !== localId)
    return withAnsweredRevision(queued, response);
  const saved = answeredEvent(written, response);
  if (saved) return withAnsweredRevision({ ...queued, id: saved.id }, response);
  if (written.kind === "create") return null;
  return withAnsweredRevision(detachedAgain(queued, written), response);
}

function overwrites(
  change: CalendarEdit,
  current: CalendarEvent,
): CalendarEdit {
  return {
    ...change,
    ...(current.revision !== undefined && { revision: current.revision }),
    previous:
      change.kind === "delete"
        ? eventFields(current)
        : previousOf(current, change.patch),
  };
}

function undoChanges(
  written: CalendarEdit[],
  response: Partial<CalendarSaveResponse>,
): CalendarChange[] {
  const answered = new Map<string, string>();
  for (const event of response.events ?? [])
    if (event.tempId) answered.set(event.tempId, event.id);
  return written
    .map((change) =>
      inverseChange(
        change,
        change.tempId ? answered.get(change.tempId) : undefined,
        calendarNewId,
      ),
    )
    .filter((change): change is CalendarChange => change !== null);
}

function useCalendarCore(
  setup: CalendarSaveSetup,
  lastRefusal: Ref<CalendarRefusal | null>,
) {
  const { raw, options, source } = setup;
  const errorPresenter = useApiErrorPresenter();
  const { processText } = useComposedText();
  const { t } = useI18n();
  const isShown = (edit: RefusedEdit<CalendarEdit>) =>
    isShownByDetails(edit, setup.details.value);
  return useBlockSave<CalendarEdit, CalendarEvent, CalendarSaveResponse>({
    keyOf: calendarEditKey,
    merge: (earlier, later) =>
      mergeEdits(earlier, later, options.value.timeZone),
    mode: () => raw.saving?.mode ?? "immediate",
    review: () => raw.saving?.review === true,
    send: useSaveRequest(setup),
    describeError: (error) =>
      errorPresenter.resolveError(error, {
        fallbackKey: "dms.action_error.generic",
      })?.message ?? t("dms.action_error.generic"),
    overwrites,
    readdress,
    showCurrent: (current) => source.applyAnswer({ events: [current] }, []),
    onAnswer: (response, written) => {
      source.applyAnswer(response, written);
      if (needsRefresh(response, written)) detach(source.refresh());
    },
    isShownByForm: isShown,
    onRefused: ([first]) => {
      if (!first) return;
      lastRefusal.value = {
        id: first.change.id,
        tempId: first.change.tempId,
        message: processText(first.message),
        field: isShown(first) ? first.field : undefined,
      };
    },
    describe: (edit) =>
      calendarSaveLine(edit, {
        format: setup.format,
        t: (key, params) => t(key, params ?? {}),
        timeZone: options.value.timeZone,
      }),
    inverse: undoChanges,
    undoSeconds: () => raw.saving?.undoSeconds,
  });
}

/**
 * The editing of a calendar around its save core: `apply` places a change
 * (asking which part of a recurring event it applies to, as `recurrence.edit`
 * says), the core writes it at once, or keeps it until the user saves when
 * `saving.mode` is `staged`, and tells how it went (toasts, Undo, Overwrite, a
 * question of the route, the review before a save), and the edits not written
 * are drawn over the events.
 */
export function useCalendarSave(setup: CalendarSaveSetup) {
  const { raw, options, source } = setup;
  const scopeOf = useRecurringScope(() => raw.recurrence?.edit);
  const lastRefusal = ref<CalendarRefusal | null>(null);
  const core = useCalendarCore(setup, lastRefusal);

  const eventById = (id: string | undefined) =>
    id ? source.data.value.events.find((event) => event.id === id) : undefined;

  async function apply(
    change: CalendarChange,
    occurrence?: CalendarOccurrence,
  ): Promise<boolean> {
    if (!options.value.editable) return false;
    lastRefusal.value = null;
    const scope =
      change.occurrence && !change.scope
        ? await scopeOf(change.kind === "delete" ? "delete" : "update")
        : change.scope;
    if (scope === null) return false;
    const event = occurrence?.event ?? eventById(change.id);
    const complete = completeChange({
      change,
      occurrence,
      event,
      scope,
      timeZone: options.value.timeZone,
    });
    const edit: CalendarEdit = event ? { ...complete, base: event } : complete;
    const key = calendarEditKey(edit);
    if (core.editOf(key)?.status === "refused") core.discard(key);
    return core.record(edit);
  }

  const isStaged = computed(
    () => options.value.editable && raw.saving?.mode === "staged",
  );
  const stagedSave = computed<CalendarStagedSave | null>(() =>
    isStaged.value ? core : null,
  );

  return {
    apply,
    lastRefusal,
    stagedSave,
    /** The events read with the changes not written laid over them, and how each shows. */
    overlay: computed(() =>
      overlayEdits(
        source.data.value.events,
        core.edits.value,
        options.value.timeZone,
      ),
    ),
  };
}

/** A live region's message and how to say a new one. */
export interface CalendarLiveMessage {
  message: Ref<string>;
  announce: (text: string) => void;
}

/** A live region's message: set again even when it is the same text. */
export function useLiveMessage(): CalendarLiveMessage {
  const message = ref("");
  const NO_BREAK = " ";
  return {
    message,
    announce: (text: string) => {
      message.value = message.value === text ? `${text}${NO_BREAK}` : text;
    },
  };
}

export type CalendarSaving = ReturnType<typeof useCalendarSave>;
