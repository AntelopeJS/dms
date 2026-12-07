import { computed, ref, type ComputedRef, type Ref } from "vue";
import AgendaRecurringPrompt from "../../components/agenda/AgendaRecurringPrompt.vue";
import { useConfirm } from "../../../composables/confirm/useConfirm";
import { useModal } from "../../../composables/containers/useModal";
import type {
  AgendaEvent,
  AgendaEventActionSerialized,
  AgendaRecurringEdit,
} from "../../../types/full-agenda.generated";
import type {
  AgendaChange,
  AgendaEventPatch,
  AgendaRecurringScope,
} from "../../../types/full-agenda-save.generated";
import type {
  AgendaContext,
  AgendaDetailsState,
  AgendaOccurrence,
} from "./agendaModel";
import {
  agendaActionRow,
  buildPatch,
  createChange,
  deleteChange,
  isOccurrenceEditable,
  meetsRowCondition,
  resolveFormFields,
  updateChange,
  validateForm,
  valuesFromOccurrence,
  lengthOfForm,
  valuesAfterPick,
  valuesFromPlacement,
  formValue,
  type AgendaFormErrors,
  type AgendaFormField,
  type AgendaFormValue,
  type AgendaFormValues,
} from "./agendaForm";
import { zonedDayKey } from "./agendaTime";

/** The scope a recurring edit applies to; `null` when the user backed out. */
type AgendaScopeAnswer = AgendaRecurringScope | null;

/**
 * Asks whether an edit of a recurring occurrence changes it alone or its
 * series, in a small modal.
 */
function useAgendaRecurringPrompt() {
  const { open } = useModal();
  const { t } = useI18n();

  async function ask(kind: "update" | "delete"): Promise<AgendaScopeAnswer> {
    const title = t("dms.agenda.details.recurring_title");
    const answer = await open<AgendaRecurringScope | undefined>({
      title,
      description: t(`dms.agenda.details.recurring_${kind}`),
      icon: "i-ph-repeat",
      component: AgendaRecurringPrompt,
      componentOptions: {
        kind,
        title,
        occurrenceLabel: t("dms.agenda.details.scope_occurrence"),
        occurrenceHint: t("dms.agenda.details.scope_occurrence_hint"),
        seriesLabel: t("dms.agenda.details.scope_series"),
        seriesHint: t("dms.agenda.details.scope_series_hint"),
      },
    }).result;
    return answer ?? null;
  }

  return { ask };
}

/**
 * The scope of a change of a recurring occurrence, as `recurringEdit` says:
 * the one it names, or the user's answer to the question; `null` when the
 * user backed out.
 */
export function useRecurringScope(
  recurringEdit: () => AgendaRecurringEdit | undefined,
) {
  const recurring = useAgendaRecurringPrompt();
  return async (
    kind: "update" | "delete",
  ): Promise<AgendaRecurringScope | null> => {
    const edit = recurringEdit() ?? "ask";
    return edit === "ask" ? recurring.ask(kind) : edit;
  };
}

/**
 * What the user typed in the open form, and on what: only the fields they
 * touched (laid over fresh values, so a move made meanwhile is kept), and
 * the refusal shown under it.
 */
interface AgendaDraft {
  key: string;
  touched: AgendaFormValues;
  refusal?: AgendaFormRefusal;
  /**
   * A new event's values as the form first showed them: its defaults (the
   * first shown calendar) must not follow the legend once the form is open.
   * An existing event's are read fresh (a move made meanwhile is kept).
   */
  base?: AgendaFormValues;
  /** The length the form last showed, in ms, for a start typed after one that did not read. */
  length?: number;
}

/**
 * One open form per agenda. Kept beside the context, not in the form: the
 * form mounts afresh when the details move between a popover and a drawer.
 */
const drafts = new WeakMap<AgendaContext, AgendaDraft>();

/** The key of the form the details show, `null` outside a form. */
function editKeyOf(state: AgendaDetailsState | null): string | null {
  if (!state || state.mode !== "edit") return null;
  if (state.occurrence) return state.occurrence.key;
  return `new@${state.placement?.start ?? ""}`;
}

/** Forgets the values typed in the agenda's form (closed, saved, cancelled). */
export function clearAgendaDraft(ctx: AgendaContext): void {
  drafts.delete(ctx);
}

/**
 * Forgets the draft once the details leave its form: another event, the
 * read view, closed. A popover turned drawer keeps it (same event, same mode).
 */
export function syncAgendaDraft(
  ctx: AgendaContext,
  state: AgendaDetailsState | null,
): void {
  const draft = drafts.get(ctx);
  if (draft && draft.key !== editKeyOf(state)) drafts.delete(ctx);
}

/** The form's error that is no field's: the route refused the change. */
export const AGENDA_FORM_REFUSED = "_form";

/** The route's refusal as the form keeps it: its message, and the field it is about. */
interface AgendaFormRefusal {
  message: string;
  field?: string;
}

/**
 * The form's errors holding only a refusal, if any: under the field it names
 * when the form shows that field, else at the foot of the form.
 */
function refusalErrors(
  refusal: AgendaFormRefusal | undefined,
  fields: readonly AgendaFormField[],
): AgendaFormErrors {
  if (!refusal?.message) return {};
  const onField = fields.some((field) => field.id === refusal.field);
  return {
    [onField && refusal.field ? refusal.field : AGENDA_FORM_REFUSED]:
      refusal.message,
  };
}

/** The question before a delete: the DMS's own words, naming the event. */
export function useDeleteQuestion() {
  const { t } = useI18n();
  return (event: Pick<AgendaEvent, "title">) => ({
    title: t("dms.agenda.details.delete_title"),
    description: t("dms.agenda.details.delete_description", {
      title: event.title,
    }),
  });
}

/** What the form of the details reads to keep its draft. */
interface AgendaDraftSetup {
  state: ComputedRef<AgendaDetailsState | null>;
  isNew: ComputedRef<boolean>;
  fields: ComputedRef<AgendaFormField[]>;
  timeZone: ComputedRef<string>;
}

/**
 * The draft of the form of the agenda `ctx`: the fields the user touched,
 * kept for a form mounted again on the same event, the length a new event
 * keeps, and the refusal the route gave.
 */
function useDetailsDraft(ctx: AgendaContext, setup: AgendaDraftSetup) {
  const { state, isNew, fields, timeZone } = setup;
  const draftKey = computed(() => editKeyOf(state.value));
  const ownDraft = () => {
    const draft = drafts.get(ctx);
    return draft && draft.key === draftKey.value ? draft : undefined;
  };
  const errors = ref<AgendaFormErrors>(
    refusalErrors(ownDraft()?.refusal, fields.value),
  );

  function touch(fieldId: string, value: AgendaFormValue): void {
    const key = draftKey.value;
    if (!key) return;
    const draft = ownDraft();
    drafts.set(ctx, {
      ...draft,
      key,
      touched: { ...draft?.touched, [fieldId]: value },
    });
  }

  function rememberLength(length: number | undefined): void {
    const draft = ownDraft();
    if (draft && length !== undefined) drafts.set(ctx, { ...draft, length });
  }

  function pick(
    fieldId: string,
    value: AgendaFormValue,
    values: AgendaFormValues,
  ): AgendaFormValues {
    const field = fields.value.find((entry) => entry.id === fieldId);
    const length = lengthOfForm(values, timeZone.value) ?? ownDraft()?.length;
    const next = field
      ? valuesAfterPick(field, value, values, {
          timeZone: timeZone.value,
          length,
        })
      : { ...values, [fieldId]: value };
    for (const [id, changed] of Object.entries(next))
      if (id === fieldId || changed !== formValue(values, id))
        touch(id, changed);
    rememberLength(lengthOfForm(next, timeZone.value) ?? length);
    return next;
  }

  function baseValues(): AgendaFormValues {
    return ownDraft()?.base ?? freshValues();
  }

  function initialValues(): AgendaFormValues {
    const key = draftKey.value;
    if (key && isNew.value && !ownDraft())
      drafts.set(ctx, { key, touched: {}, base: freshValues() });
    return { ...baseValues(), ...ownDraft()?.touched };
  }

  function valuesToSave(values: AgendaFormValues): AgendaFormValues {
    const touched = ownDraft()?.touched ?? {};
    const picked = Object.fromEntries(
      Object.keys(touched).map((id) => [id, values[id] ?? touched[id]]),
    );
    return { ...baseValues(), ...picked };
  }

  function rememberRefusal(refusal: AgendaFormRefusal): void {
    errors.value = refusalErrors(refusal, fields.value);
    const key = draftKey.value;
    if (key)
      drafts.set(ctx, {
        ...ownDraft(),
        key,
        touched: ownDraft()?.touched ?? {},
        refusal,
      });
  }

  function freshValues(): AgendaFormValues {
    const open = state.value;
    if (open?.occurrence)
      return valuesFromOccurrence(
        open.occurrence,
        fields.value,
        timeZone.value,
      );
    const calendarId =
      open?.calendarId ??
      ctx.calendars.value.find(
        (calendar) => !ctx.hiddenCalendars.value.has(calendar.id),
      )?.id;
    if (!open?.placement) return {};
    return valuesFromPlacement(open.placement, fields.value, timeZone.value, {
      calendarId,
    });
  }

  return { errors, touch, pick, initialValues, valuesToSave, rememberRefusal };
}

/** What a save of the details form reads and keeps. */
interface AgendaDetailsSaveSetup {
  occurrence: ComputedRef<AgendaOccurrence | null>;
  fields: ComputedRef<AgendaFormField[]>;
  timeZone: ComputedRef<string>;
  saving: Ref<boolean>;
  draft: ReturnType<typeof useDetailsDraft>;
}

/** How the details form of the agenda `ctx` saves, asking first which part of a recurring event it changes. */
function useDetailsSave(ctx: AgendaContext, setup: AgendaDetailsSaveSetup) {
  const { occurrence, fields, timeZone, saving } = setup;
  const { errors, valuesToSave, rememberRefusal } = setup.draft;
  const scopeOf = useRecurringScope(() => ctx.options.value.raw.recurringEdit);

  async function scopeFor(
    target: AgendaOccurrence,
    kind: "update" | "delete",
  ): Promise<AgendaScopeAnswer | undefined> {
    return target.recurring ? scopeOf(kind) : undefined;
  }

  async function changeOf(
    patch: AgendaEventPatch,
    target: AgendaOccurrence | null,
  ): Promise<AgendaChange | null | undefined> {
    if (!target) return createChange(patch);
    const scope = await scopeFor(target, "update");
    if (scope === null) return null;
    return updateChange(target, patch, timeZone.value, scope) ?? undefined;
  }

  async function save(values: AgendaFormValues): Promise<boolean> {
    const saved = valuesToSave(values);
    errors.value = validateForm(fields.value, saved, timeZone.value);
    if (Object.keys(errors.value).length > 0) return false;
    const patch = buildPatch(fields.value, saved, timeZone.value);
    const target = occurrence.value;
    const change = await changeOf(patch, target);
    if (change === null) return false;
    saving.value = true;
    try {
      if (change && !(await ctx.apply(change, target ?? undefined))) {
        const refusal = ctx.lastRefusal.value;
        if (refusal)
          rememberRefusal({ message: refusal.message, field: refusal.field });
        return false;
      }
      clearAgendaDraft(ctx);
      ctx.closeDetails();
      showSavedDay(patch);
      return true;
    } finally {
      saving.value = false;
    }
  }

  function showSavedDay(patch: AgendaEventPatch): void {
    if (patch.start === undefined) return;
    const day = zonedDayKey(Date.parse(patch.start), timeZone.value);
    const { from, to } = ctx.range.value;
    if (day < from || day > to) ctx.goTo(day);
  }

  return { scopeFor, save };
}

/** The details of the agenda `ctx`, as its details components use them. */
export function useAgendaDetails(ctx: AgendaContext) {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const deleteQuestion = useDeleteQuestion();

  const state = computed(() => ctx.details.value);
  const occurrence = computed(() => state.value?.occurrence ?? null);
  const isNew = computed(() => Boolean(state.value) && !occurrence.value);
  const timeZone = computed(() => ctx.options.value.timeZone);
  const fields = computed(() =>
    resolveFormFields({
      fields: ctx.options.value.fields,
      calendars: ctx.calendars.value,
    }),
  );
  const canEdit = computed(() => {
    if (isNew.value) return ctx.options.value.canCreate;
    const open = occurrence.value;
    return open
      ? isOccurrenceEditable(open, ctx.options.value.editable)
      : false;
  });
  const canDelete = computed(
    () => canEdit.value && Boolean(occurrence.value?.canDelete),
  );
  const saving = ref(false);
  const draft = useDetailsDraft(ctx, { state, isNew, fields, timeZone });
  const { errors, touch, pick, initialValues } = draft;

  function edit(): void {
    if (!state.value || !canEdit.value) return;
    errors.value = {};
    ctx.details.value = { ...state.value, mode: "edit" };
  }

  function cancel(): void {
    errors.value = {};
    clearAgendaDraft(ctx);
    const open = state.value;
    if (!open?.occurrence || ctx.options.value.raw.details?.editDirectly) {
      ctx.closeDetails();
      return;
    }
    ctx.details.value = { ...open, mode: "view" };
  }

  const { scopeFor, save } = useDetailsSave(ctx, {
    occurrence,
    fields,
    timeZone,
    saving,
    draft,
  });

  function confirmDelete(target: AgendaOccurrence): Promise<boolean> {
    return confirm({
      ...deleteQuestion(target.event),
      color: "error",
      confirmLabel: t("dms.agenda.details.delete"),
      initialFocus: "cancel",
    });
  }

  async function remove(): Promise<void> {
    const target = occurrence.value;
    if (!target || !canDelete.value) return;
    const asks =
      Boolean(target.recurring) &&
      (ctx.options.value.raw.recurringEdit ?? "ask") === "ask";
    const scope = await scopeFor(target, "delete");
    if (scope === null) return;
    if (!asks && !(await confirmDelete(target))) return;
    ctx.closeDetails();
    await ctx.apply(deleteChange(target, timeZone.value, scope), target);
  }

  function actionsOf(target: AgendaOccurrence): AgendaEventActionSerialized[] {
    const row = agendaActionRow(target, timeZone.value);
    return ctx.options.value.eventActions.filter((action) =>
      meetsRowCondition(action.visibleWhen, row),
    );
  }

  function runAction(
    action: AgendaEventActionSerialized,
    target: AgendaOccurrence,
  ) {
    ctx.runEventAction(action, target);
  }

  return {
    state,
    occurrence,
    isNew,
    fields,
    canEdit,
    canDelete,
    saving,
    errors,
    initialValues,
    touch,
    pick,
    timeZone,
    edit,
    cancel,
    save,
    remove,
    actionsOf,
    runAction,
    close: () => ctx.closeDetails(),
  };
}

export type AgendaDetailsApi = ReturnType<typeof useAgendaDetails>;
