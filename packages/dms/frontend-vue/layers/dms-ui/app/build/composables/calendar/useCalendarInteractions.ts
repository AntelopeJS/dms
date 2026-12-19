import type { Data } from "../../components/table/Table.types";
import { onMounted, watch, type ComputedRef, type Ref } from "vue";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type {
  CalendarEventActionSerialized,
  CalendarToolbarActionSerialized,
} from "../../../types/calendar.generated";
import type { CalendarChange } from "../../../types/calendar-save.generated";
import type { ActionTarget } from "../../../composables/table-view/types/action-target";
import { useActionTargets } from "../actions/useActionTargets";
import type {
  CalendarContext,
  CalendarDetailsState,
  CalendarFormat,
  CalendarOccurrence,
  CalendarPlacement,
  CalendarViewRange,
  CalendarOptions,
  ResolvedCalendarOptions,
} from "./calendarModel";
import type { CalendarDropTarget } from "./calendarDragModel";
import {
  calendarActionRow,
  isOccurrenceEditable,
  shortcutAction,
  shortcutLetters,
  type CalendarFormDefaults,
} from "./calendarForm";
import {
  calendarEventUrlKey,
  readCalendarUrlEvent,
  writeCalendarUrlEntries,
} from "./calendarUrlState";
import { exportCalendarIcs } from "./calendarIcs";
import { describeOccurrence } from "./calendarDescribe";
import { newEventPlacement, placementOfTarget } from "./calendarPlacement";

export interface CalendarInteractionSetup {
  raw: CalendarOptions;
  componentId: string;
  pageId: string;
  options: ComputedRef<ResolvedCalendarOptions>;
  range: ComputedRef<CalendarViewRange>;
  /** The id of the view drawn (`{{row.view}}` of a toolbar action). */
  viewId: () => string;
  /** The view drawn has no times, only days (the year): "+ New" drafts a whole day. */
  drawsWholeDays: () => boolean;
  today: ComputedRef<string>;
  now: Ref<number>;
  format: CalendarFormat;
  occurrences: ComputedRef<CalendarOccurrence[]>;
  /** The category a new event starts in: the first shown. */
  newEventCategory: () => string | undefined;
  /** Whether an event can be created on the resource (`editable: false` refuses). */
  isResourceEditable: (resourceId: string) => boolean;
  /** The data was read once and no read runs: a deep-linked event missing is gone. */
  isSettled: () => boolean;
  apply: CalendarContext["apply"];
  refresh: () => Promise<void>;
  text: (value: BlockText | undefined) => string;
  /** The details open: the save core reads it to tell whether a form shows a refusal. */
  details: Ref<CalendarDetailsState | null>;
}

type RunTarget = (
  target: ActionTarget,
  label: string,
  row: Data,
  icon?: string,
) => void;

function useTargetRunner(setup: CalendarInteractionSetup): RunTarget {
  const errorPresenter = useApiErrorPresenter();
  const { handleCustomRowAction } = useActionTargets({
    api: useAuthFetch().$authFetch,
    componentId: setup.componentId,
    pageId: setup.pageId,
    refreshCallback: () => void setup.refresh(),
    handleApiError: (error, title) =>
      errorPresenter.presentError(error, {
        fallbackKey: title ?? "error.500.description",
      }),
    rowIdKey: "id",
  });
  return (target, label, row, icon) =>
    handleCustomRowAction({ label, icon, target }, row);
}

function useCalendarCreate(setup: CalendarInteractionSetup) {
  const { raw, options, details } = setup;

  function openNew(
    placement: CalendarPlacement,
    prefill: CalendarFormDefaults = {},
  ): boolean {
    if (!options.value.canCreate) return false;
    details.value = {
      occurrence: null,
      placement,
      prefill: {
        ...prefill,
        categoryId: prefill.categoryId ?? setup.newEventCategory(),
      },
      mode: "edit",
      container: raw.details?.container ?? "drawer",
    };
    return true;
  }

  function createAt(placement: CalendarPlacement, resourceId?: string): void {
    if (resourceId === undefined) {
      openNew(placement);
      return;
    }
    if (setup.isResourceEditable(resourceId))
      openNew(placement, { resourceIds: [resourceId] });
  }

  function clickEmpty(target: CalendarDropTarget, double: boolean): void {
    if (!options.value.canCreate) return;
    const trigger = options.value.createTrigger;
    if (trigger === "drag" || (trigger === "doubleClick") !== double) return;
    createAt(placementOfTarget(target, options.value), target.resourceId);
  }

  function createNew(): void {
    createAt(
      newEventPlacement(
        setup.range.value,
        setup.today.value,
        setup.now.value,
        options.value,
        setup.drawsWholeDays(),
      ),
    );
  }

  return { openNew, createAt, clickEmpty, createNew };
}

/**
 * What the calendar does on a click: open an event (its details), create one
 * (see `useCalendarCreate`), remove one, run the event and toolbar actions,
 * export the range; the open event kept in the URL (`<componentId>.event`)
 * and opened again on load.
 */
export function useCalendarInteractions(setup: CalendarInteractionSetup) {
  const { raw, options, details } = setup;
  const { t } = useI18n();
  const timeZone = () => options.value.timeZone;
  const runTarget = useTargetRunner(setup);
  const create = useCalendarCreate(setup);

  const writeOpenEvent = (key?: string) =>
    writeCalendarUrlEntries({ [calendarEventUrlKey(setup.componentId)]: key });

  function open(occurrence: CalendarOccurrence): void {
    if (occurrence.details === false) return;
    const direct =
      raw.details?.editDirectly === true &&
      isOccurrenceEditable(occurrence, options.value.editable);
    details.value = {
      occurrence,
      mode: direct ? "edit" : "view",
      container: occurrence.details,
    };
    writeOpenEvent(occurrence.key);
  }

  function closeDetails(): void {
    if (!details.value) return;
    details.value = null;
    writeOpenEvent(undefined);
  }

  async function remove(occurrence: CalendarOccurrence): Promise<void> {
    if (!occurrence.canDelete) return;
    const change: CalendarChange = {
      kind: "delete",
      id: occurrence.recurring?.seriesId ?? occurrence.event.id,
      ...(occurrence.recurring && {
        occurrence: occurrence.recurring.occurrence,
      }),
    };
    if (details.value?.occurrence?.key === occurrence.key) closeDetails();
    await setup.apply(change, occurrence);
  }

  const runEventAction = (
    action: CalendarEventActionSerialized,
    occurrence: CalendarOccurrence,
  ) => {
    const row = calendarActionRow(occurrence, timeZone());
    runTarget(action.target, setup.text(action.label), row, action.icon);
  };
  const runShortcut = (letter: string, occurrence: CalendarOccurrence) => {
    const row = calendarActionRow(occurrence, timeZone());
    const action = shortcutAction(options.value.eventActions, letter, row);
    if (action) runEventAction(action, occurrence);
  };
  const runToolbarAction = (action: CalendarToolbarActionSerialized) => {
    const { from, to } = setup.range.value;
    const row = { from, to, view: setup.viewId() };
    runTarget(action.target, setup.text(action.label), row, action.icon);
  };
  const categoryLabel = (occurrence: CalendarOccurrence) =>
    occurrence.category ? setup.text(occurrence.category.label) : "";

  reopenLinkedEvent(setup, open, writeOpenEvent);

  return {
    details,
    ...create,
    open,
    closeDetails,
    remove,
    runEventAction,
    runShortcut,
    shortcutLetters: () => shortcutLetters(options.value.eventActions),
    runToolbarAction,
    exportIcs: () =>
      exportCalendarIcs(setup.occurrences.value, {
        name: setup.text(raw.title),
        range: setup.range.value,
        categoryLabel,
      }),
    describe: (occurrence: CalendarOccurrence) =>
      describeOccurrence(occurrence, {
        format: setup.format,
        t: (key, params) => t(key, params ?? {}),
        categoryLabel,
      }),
  };
}

function reopenLinkedEvent(
  setup: CalendarInteractionSetup,
  open: (occurrence: CalendarOccurrence) => void,
  write: (key?: string) => void,
): void {
  let linked = readCalendarUrlEvent(useDmsRoute().query, setup.componentId);
  onMounted(() => {
    if (!linked) return;
    watch(
      [setup.occurrences, () => setup.isSettled()],
      ([occurrences, isSettled]) => {
        if (!linked) return;
        const key = linked;
        const found = occurrences.find(
          (entry) => entry.key === key || entry.event.id === key,
        );
        if (found) {
          linked = undefined;
          open(found);
          return;
        }
        if (!isSettled) return;
        linked = undefined;
        write(undefined);
      },
      { immediate: true },
    );
  });
}
