import { HttpMethod } from "#dms-core/app/types/http";
import { detach } from "../detach";
import { computed, ref, type ComputedRef, type Ref } from "vue";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import type { AgendaEvent } from "../../../types/full-agenda.generated";
import type {
  AgendaChange,
  AgendaChangeKind,
  AgendaSaveRequest,
  AgendaSaveResponse,
  AgendaSavedEvent,
} from "../../../types/full-agenda-save.generated";
import { resolveUrlVariables } from "../../utils/urlVariables";
import { useBlockSave } from "../block-save/useBlockSave";
import { useRecurringScope } from "./useAgendaDetails";
import type {
  AgendaDetailsState,
  AgendaEdit,
  AgendaFormat,
  AgendaOccurrence,
  AgendaRange,
  AgendaRefusal,
  AgendaStagedSave,
  FullAgendaOptions,
  ResolvedAgendaOptions,
  ResolvedAgendaView,
} from "./agendaModel";
import {
  agendaEditKey,
  eventFields,
  inverseChange,
  mergeChanges,
  mergedKind,
  overlayEdits,
  previousOf,
} from "./agendaChanges";
import { mergePatch } from "./agendaPatch";
import { agendaNewId, completeChange } from "./agendaApply";
import { isFormOf } from "./agendaFormChanges";
import { occurrenceKey } from "./agendaRecurrence";
import { agendaSaveLine } from "./agendaSaveLines";
import { needsRefresh } from "./agendaData";
import type { AgendaDataSource } from "./useAgendaData";

export interface AgendaSaveSetup {
  raw: FullAgendaOptions;
  options: ComputedRef<ResolvedAgendaOptions>;
  routeParams: () => Record<string, string> | undefined;
  source: AgendaDataSource;
  range: ComputedRef<AgendaRange>;
  view: ComputedRef<ResolvedAgendaView>;
  /** The agenda's formats: the review words the day and the time of an edit with them. */
  format: AgendaFormat;
  /** The details open, whose form shows the refusal of its own change under a field. */
  details: Ref<AgendaDetailsState | null>;
}

const FORM_KINDS: ReadonlySet<AgendaChangeKind> = new Set(["create", "update"]);

function withFormFields(
  answer: AgendaSaveResponse | null,
  changes: AgendaChange[],
  details: AgendaDetailsState | null,
): AgendaSaveResponse | null {
  if (!answer?.errors) return answer;
  return {
    ...answer,
    errors: answer.errors.map(({ field, ...refusal }) => {
      const change = changes[refusal.index];
      return field !== undefined &&
        change !== undefined &&
        FORM_KINDS.has(change.kind) &&
        isFormOf(details, change)
        ? { ...refusal, field }
        : refusal;
    }),
  };
}

function useSaveRequest(setup: AgendaSaveSetup) {
  const { raw } = setup;
  const { $authFetch } = useAuthFetch();
  const route = useDmsRoute();
  return async (
    request: Pick<AgendaSaveRequest, "force" | "overwrite"> & {
      changes: AgendaEdit[];
    },
  ): Promise<AgendaSaveResponse | null> => {
    const url = resolveUrlVariables(raw.saveUrl, {
      routeParams: setup.routeParams(),
      routeQuery: route.query,
    });
    if (!url) throw new Error("The saveUrl holds a token with no value.");
    const body: AgendaSaveRequest = {
      ...request,
      changes: request.changes.map(({ base: _base, ...change }) => change),
      conflicts: raw.conflicts ?? "overwrite",
      from: setup.range.value.from,
      to: setup.range.value.to,
      view: setup.view.value.id,
    };
    const answer = await $authFetch<AgendaSaveResponse>(url, {
      method: HttpMethod.post,
      body,
    });
    return withFormFields(answer, body.changes, setup.details.value);
  };
}

function mergeEdits(
  earlier: AgendaEdit | undefined,
  later: AgendaEdit,
  timeZone: string,
): AgendaEdit | null {
  if (!earlier) return later;
  const merged = mergeChanges(earlier, later, timeZone);
  const base = earlier.base ?? later.base;
  return merged && (base ? { ...merged, base } : merged);
}

function withAnsweredRevision(
  change: AgendaEdit,
  response: Partial<AgendaSaveResponse>,
): AgendaEdit {
  const answered = response.events?.find((event) => event.id === change.id);
  return answered?.revision === undefined
    ? change
    : { ...change, revision: answered.revision };
}

function localIdOf(written: AgendaEdit): string | undefined {
  if (written.tempId) return written.tempId;
  if (written.scope === "occurrence" && written.id && written.occurrence)
    return occurrenceKey(written.id, written.occurrence);
  return undefined;
}

function answeredEvent(
  written: AgendaEdit,
  response: Partial<AgendaSaveResponse>,
): AgendaSavedEvent | undefined {
  const events = response.events ?? [];
  if (written.tempId)
    return events.find((event) => event.tempId === written.tempId);
  const detached = events.filter(
    (event) => event.id !== written.id && !event.tempId,
  );
  return detached.length === 1 ? detached[0] : undefined;
}

function detachedAgain(queued: AgendaEdit, written: AgendaEdit): AgendaEdit {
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
  queued: AgendaEdit,
  written: AgendaEdit,
  response: Partial<AgendaSaveResponse>,
): AgendaEdit | null {
  const localId = localIdOf(written);
  if (localId === undefined || queued.id !== localId)
    return withAnsweredRevision(queued, response);
  const saved = answeredEvent(written, response);
  if (saved) return withAnsweredRevision({ ...queued, id: saved.id }, response);
  if (written.kind === "create") return null;
  return withAnsweredRevision(detachedAgain(queued, written), response);
}

function overwrites(change: AgendaEdit, current: AgendaEvent): AgendaEdit {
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
  written: AgendaEdit[],
  response: Partial<AgendaSaveResponse>,
): AgendaChange[] {
  const answered = new Map<string, string>();
  for (const event of response.events ?? [])
    if (event.tempId) answered.set(event.tempId, event.id);
  return written
    .map((change) =>
      inverseChange(
        change,
        change.tempId ? answered.get(change.tempId) : undefined,
        agendaNewId,
      ),
    )
    .filter((change): change is AgendaChange => change !== null);
}

function useAgendaCore(
  setup: AgendaSaveSetup,
  lastRefusal: Ref<AgendaRefusal | null>,
) {
  const { raw, options, source } = setup;
  const errorPresenter = useApiErrorPresenter();
  const { processText } = useComposedText();
  const { t } = useI18n();
  return useBlockSave<AgendaEdit, AgendaEvent, AgendaSaveResponse>({
    keyOf: agendaEditKey,
    merge: (earlier, later) =>
      mergeEdits(earlier, later, options.value.timeZone),
    mode: () => raw.saveMode ?? "immediate",
    review: () => raw.review === true,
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
    onRefused: ([first]) => {
      if (!first) return;
      lastRefusal.value = {
        id: first.change.id,
        tempId: first.change.tempId,
        message: processText(first.message),
        field: first.field,
      };
    },
    describe: (edit) =>
      agendaSaveLine(edit, {
        format: setup.format,
        t: (key, params) => t(key, params ?? {}),
        timeZone: options.value.timeZone,
      }),
    inverse: undoChanges,
    undoSeconds: () => raw.undoSeconds,
  });
}

/**
 * The editing of an agenda around its save core: `apply` places a change
 * (asking which part of a recurring event it applies to, as `recurringEdit`
 * says), the core writes it at once, or keeps it until the user saves when
 * `saveMode` is `staged`, and tells how it went (toasts, Undo, Overwrite, a
 * question of the route, the review before a save), and the edits not written
 * are drawn over the events.
 */
export function useAgendaSave(setup: AgendaSaveSetup) {
  const { raw, options, source } = setup;
  const scopeOf = useRecurringScope(() => raw.recurringEdit);
  const lastRefusal = ref<AgendaRefusal | null>(null);
  const core = useAgendaCore(setup, lastRefusal);

  const eventById = (id: string | undefined) =>
    id ? source.data.value.events.find((event) => event.id === id) : undefined;

  async function apply(
    change: AgendaChange,
    occurrence?: AgendaOccurrence,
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
    const edit: AgendaEdit = event ? { ...complete, base: event } : complete;
    const key = agendaEditKey(edit);
    if (core.editOf(key)?.status === "refused") core.discard(key);
    return core.record(edit);
  }

  const isStaged = computed(
    () => options.value.editable && raw.saveMode === "staged",
  );
  const stagedSave = computed<AgendaStagedSave | null>(() =>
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
export interface AgendaLiveMessage {
  message: Ref<string>;
  announce: (text: string) => void;
}

/** A live region's message: set again even when it is the same text. */
export function useLiveMessage(): AgendaLiveMessage {
  const message = ref("");
  const NO_BREAK = " ";
  return {
    message,
    announce: (text: string) => {
      message.value = message.value === text ? `${text}${NO_BREAK}` : text;
    },
  };
}

export type AgendaSaving = ReturnType<typeof useAgendaSave>;
