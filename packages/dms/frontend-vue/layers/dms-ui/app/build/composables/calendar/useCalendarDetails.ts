import { computed, ref, type ComputedRef, type Ref } from "vue";
import CalendarRecurringPrompt from "../../components/calendar/CalendarRecurringPrompt.vue";
import { useConfirm } from "../../../composables/confirm/useConfirm";
import { useModal } from "../../../composables/containers/useModal";
import type {
  CalendarChange,
  CalendarEvent,
  CalendarEventActionSerialized,
  CalendarEventPatch,
  CalendarRecurringEdit,
  CalendarRecurringScope,
} from "../../../types/calendar.generated";
import type {
  CalendarContext,
  CalendarDetailsState,
  CalendarOccurrence,
} from "./calendarModel";
import { placementPatch } from "./calendarDragChange";
import {
  calendarActionRow,
  buildPatch,
  createChange,
  deleteChange,
  isActionOffered,
  resolveFormFields,
  updateChange,
  validateForm,
  valuesFromOccurrence,
  lengthOfForm,
  valuesAfterPick,
  valuesFromPlacement,
  type CalendarFormErrors,
  type CalendarFormField,
  type CalendarFormValues,
} from "./calendarForm";
import { dataValue, type CalendarPatchValue } from "./calendarPatchFields";
import { parseDay } from "./calendarTime";

/**
 * The scope of a change of a recurring occurrence, as `recurrence.edit` says:
 * the one it names, or the user's answer to the question; `null` when the
 * user backed out.
 */
export function useRecurringScope(
  recurringEdit: () => CalendarRecurringEdit | undefined,
) {
  const { open } = useModal();
  const { t } = useI18n();
  return async (
    kind: "update" | "delete",
  ): Promise<CalendarRecurringScope | null> => {
    const edit = recurringEdit() ?? "ask";
    if (edit !== "ask") return edit;
    const title = t("dms.calendar.details.recurring_title");
    const answer = await open<CalendarRecurringScope | undefined>({
      title,
      description: t(`dms.calendar.details.recurring_${kind}`),
      icon: "i-ph-repeat",
      component: CalendarRecurringPrompt,
      componentOptions: {
        kind,
        title,
        occurrenceLabel: t("dms.calendar.details.scope_occurrence"),
        occurrenceHint: t("dms.calendar.details.scope_occurrence_hint"),
        seriesLabel: t("dms.calendar.details.scope_series"),
        seriesHint: t("dms.calendar.details.scope_series_hint"),
      },
    }).result;
    return answer ?? null;
  };
}

interface CalendarDraft {
  key: string;
  touched: CalendarFormValues;
  refusal?: CalendarFormRefusal;
  base?: CalendarFormValues;
  length?: number;
}

const drafts = new WeakMap<CalendarContext, CalendarDraft>();

function editKeyOf(state: CalendarDetailsState | null): string | null {
  if (!state || state.mode !== "edit") return null;
  if (state.occurrence) return state.occurrence.key;
  return `new@${state.placement?.start ?? ""}`;
}

/** Forgets the values typed in the calendar's form (closed, saved, cancelled). */
function clearCalendarDraft(ctx: CalendarContext): void {
  drafts.delete(ctx);
}

/**
 * Forgets the draft once the details leave its form: another event, the
 * read view, closed. A popover turned drawer keeps it (same event, same mode).
 */
export function syncCalendarDraft(
  ctx: CalendarContext,
  state: CalendarDetailsState | null,
): void {
  const draft = drafts.get(ctx);
  if (draft && draft.key !== editKeyOf(state)) drafts.delete(ctx);
}

/** The form's error that is no field's: the route refused the change. */
export const CALENDAR_FORM_REFUSED = "_form";

interface CalendarFormRefusal {
  message: string;
  field?: string;
}

function refusalErrors(
  refusal: CalendarFormRefusal | undefined,
  fields: readonly CalendarFormField[],
): CalendarFormErrors {
  if (!refusal?.message) return {};
  const onField = fields.some((field) => field.id === refusal.field);
  return {
    [onField && refusal.field ? refusal.field : CALENDAR_FORM_REFUSED]:
      refusal.message,
  };
}

/** Asks before a delete, in the DMS's own words naming the event; resolves whether the user went on. */
export function useConfirmDelete() {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  return (event: Pick<CalendarEvent, "title">): Promise<boolean> =>
    confirm({
      title: t("dms.calendar.details.delete_title"),
      description: t("dms.calendar.details.delete_description", {
        title: event.title,
      }),
      color: "error",
      confirmLabel: t("dms.calendar.details.delete"),
      initialFocus: "cancel",
    });
}

interface CalendarDraftSetup {
  state: ComputedRef<CalendarDetailsState | null>;
  isNew: ComputedRef<boolean>;
  fields: ComputedRef<CalendarFormField[]>;
  timeZone: ComputedRef<string>;
}

function useDetailsDraft(ctx: CalendarContext, setup: CalendarDraftSetup) {
  const { state, isNew, fields, timeZone } = setup;
  const draftKey = computed(() => editKeyOf(state.value));
  const ownDraft = () => {
    const draft = drafts.get(ctx);
    return draft && draft.key === draftKey.value ? draft : undefined;
  };
  const errors = ref<CalendarFormErrors>(
    refusalErrors(ownDraft()?.refusal, fields.value),
  );

  function touch(fieldId: string, value: CalendarPatchValue): void {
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
    value: CalendarPatchValue,
    values: CalendarFormValues,
  ): CalendarFormValues {
    const field = fields.value.find((entry) => entry.id === fieldId);
    const length = lengthOfForm(values, timeZone.value) ?? ownDraft()?.length;
    const next = field
      ? valuesAfterPick(field, value, values, {
          timeZone: timeZone.value,
          length,
        })
      : { ...values, [fieldId]: value };
    for (const [id, changed] of Object.entries(next))
      if (id === fieldId || changed !== dataValue(values, id))
        touch(id, changed);
    rememberLength(lengthOfForm(next, timeZone.value) ?? length);
    return next;
  }

  function baseValues(): CalendarFormValues {
    return ownDraft()?.base ?? freshValues();
  }

  function initialValues(): CalendarFormValues {
    const key = draftKey.value;
    if (key && isNew.value && !ownDraft())
      drafts.set(ctx, { key, touched: {}, base: freshValues() });
    return { ...baseValues(), ...ownDraft()?.touched };
  }

  function valuesToSave(values: CalendarFormValues): CalendarFormValues {
    const touched = ownDraft()?.touched ?? {};
    const picked = Object.fromEntries(
      Object.keys(touched).map((id) => [id, values[id] ?? touched[id]]),
    );
    return { ...baseValues(), ...picked };
  }

  function rememberRefusal(refusal: CalendarFormRefusal): void {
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

  function freshValues(): CalendarFormValues {
    const open = state.value;
    if (open?.occurrence)
      return valuesFromOccurrence(
        open.occurrence,
        fields.value,
        timeZone.value,
      );
    if (!open?.placement) return {};
    const categoryId =
      open.prefill?.categoryId ??
      ctx.categories.value.find(
        (category) =>
          category.editable !== false &&
          !ctx.hiddenCategories.value.has(category.id),
      )?.id;
    return valuesFromPlacement(open.placement, fields.value, timeZone.value, {
      ...open.prefill,
      categoryId,
    });
  }

  return {
    errors,
    touch,
    pick,
    baseValues,
    initialValues,
    valuesToSave,
    rememberRefusal,
  };
}

interface CalendarDetailsSaveSetup {
  occurrence: ComputedRef<CalendarOccurrence | null>;
  fields: ComputedRef<CalendarFormField[]>;
  timeZone: ComputedRef<string>;
  saving: Ref<boolean>;
  draft: ReturnType<typeof useDetailsDraft>;
}

function useDetailsSave(ctx: CalendarContext, setup: CalendarDetailsSaveSetup) {
  const { occurrence, fields, timeZone, saving } = setup;
  const { errors, baseValues, valuesToSave, rememberRefusal } = setup.draft;
  const scopeOf = useRecurringScope(
    () => ctx.options.value.raw.recurrence?.edit,
  );

  async function scopeFor(
    target: CalendarOccurrence,
    kind: "update" | "delete",
  ): Promise<CalendarRecurringScope | null | undefined> {
    return target.recurring ? scopeOf(kind) : undefined;
  }

  function withOpenResources(patch: CalendarEventPatch): CalendarEventPatch {
    const resourceIds = ctx.details.value?.prefill?.resourceIds;
    if (!resourceIds || patch.resourceIds !== undefined) return patch;
    return { ...patch, resourceIds };
  }

  function withOpenTimes(patch: CalendarEventPatch): CalendarEventPatch {
    const placement = ctx.details.value?.placement;
    if (!placement || patch.start !== undefined) return patch;
    return { ...placementPatch(placement, timeZone.value), ...patch };
  }

  async function changeOf(
    patch: CalendarEventPatch,
    target: CalendarOccurrence | null,
  ): Promise<CalendarChange | null | undefined> {
    if (!target) return createChange(withOpenTimes(withOpenResources(patch)));
    const scope = await scopeFor(target, "update");
    if (scope === null) return null;
    return updateChange(target, patch, timeZone.value, scope) ?? undefined;
  }

  async function save(values: CalendarFormValues): Promise<boolean> {
    const saved = valuesToSave(values);
    const target = occurrence.value;
    errors.value = validateForm(
      fields.value,
      saved,
      timeZone.value,
      target ? baseValues() : undefined,
    );
    if (Object.keys(errors.value).length > 0) return false;
    const patch = buildPatch(fields.value, saved, timeZone.value);
    const opened = ctx.details.value;
    const isReplaced = () =>
      ctx.details.value !== null && ctx.details.value !== opened;
    const change = await changeOf(patch, target);
    if (change === null) return false;
    saving.value = true;
    try {
      if (change && !(await ctx.apply(change, target ?? undefined))) {
        const refusal = ctx.lastRefusal.value;
        if (refusal && !isReplaced())
          rememberRefusal({ message: refusal.message, field: refusal.field });
        return false;
      }
      if (isReplaced()) return true;
      clearCalendarDraft(ctx);
      ctx.closeDetails();
      showSavedDay(patch);
      return true;
    } finally {
      saving.value = false;
    }
  }

  function showSavedDay(patch: CalendarEventPatch): void {
    const day = parseDay(patch.start, timeZone.value);
    if (!day) return;
    const { from, to } = ctx.range.value;
    if (day < from || day > to) ctx.goTo(day);
  }

  return { scopeFor, save };
}

/** The details of the calendar `ctx`, as its details components use them. */
export function useCalendarDetails(ctx: CalendarContext) {
  const confirmDelete = useConfirmDelete();

  const state = computed(() => ctx.details.value);
  const occurrence = computed(() => state.value?.occurrence ?? null);
  const isNew = computed(() => Boolean(state.value) && !occurrence.value);
  const timeZone = computed(() => ctx.options.value.timeZone);
  const fields = computed(() =>
    resolveFormFields({
      fields: ctx.options.value.fields,
      categories: ctx.categories.value,
      resources: ctx.resources.value,
    }),
  );
  const canEdit = computed(() => {
    if (isNew.value) return ctx.options.value.canCreate;
    return occurrence.value?.canEdit ?? false;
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
    clearCalendarDraft(ctx);
    const open = state.value;
    if (
      !open?.occurrence ||
      ctx.options.value.raw.editing?.details?.editDirectly
    ) {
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

  async function remove(): Promise<void> {
    const target = occurrence.value;
    if (!target || !canDelete.value) return;
    const asks =
      Boolean(target.recurring) &&
      (ctx.options.value.raw.recurrence?.edit ?? "ask") === "ask";
    const scope = await scopeFor(target, "delete");
    if (scope === null) return;
    if (!asks && !(await confirmDelete(target.event))) return;
    ctx.closeDetails();
    await ctx.apply(deleteChange(target, timeZone.value, scope), target);
  }

  function actionsOf(
    target: CalendarOccurrence,
  ): CalendarEventActionSerialized[] {
    const row = calendarActionRow(target, timeZone.value);
    return ctx.options.value.eventActions.filter((action) =>
      isActionOffered(action, row),
    );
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
    runAction: ctx.runEventAction,
    close: ctx.closeDetails,
  };
}

export type CalendarDetailsApi = ReturnType<typeof useCalendarDetails>;
