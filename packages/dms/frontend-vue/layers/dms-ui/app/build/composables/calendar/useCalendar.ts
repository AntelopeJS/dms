import {
  computed,
  inject,
  markRaw,
  provide,
  ref,
  watch,
  type InjectionKey,
  type Ref,
} from "vue";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import { useConfirmDelete } from "./useCalendarDetails";
import { followRefresh } from "./calendarDetailsSync";
import type {
  CalendarContext,
  CalendarDetailsState,
  CalendarOccurrence,
} from "./calendarModel";
import type { CalendarDragController } from "./calendarDragModel";
import { useCalendarDrag } from "./useCalendarDrag";
import {
  useCalendarFrame,
  type CalendarSetup,
  type TextOf,
} from "./useCalendarFrame";
import { isCalendarEditable } from "./calendarOptions";
import type { CalendarNavigation } from "./useCalendarNavigation";
import { useCalendarData, type CalendarDataSource } from "./useCalendarData";
import {
  useCalendarSave,
  useLiveMessage,
  type CalendarSaving,
} from "./useCalendarSave";
import { useCalendarFilterState } from "./useCalendarFilterState";
import { useCalendarInteractions } from "./useCalendarInteractions";
import { useCalendarOccurrences } from "./useCalendarOccurrences";
import { useCalendarResources } from "./useCalendarResources";
import { useCalendarShortcuts } from "./calendarShortcuts";
import { detach } from "../detach";
import { useCalendarPropose } from "./useCalendarPropose";

const CALENDAR_CONTEXT: InjectionKey<CalendarContext> =
  Symbol.for("dms-calendar");

/** The context of the calendar a part sits in (`useCalendar` provides it). */
export function useCalendarContext(): CalendarContext {
  const context = inject(CALENDAR_CONTEXT);
  if (!context) throw new Error("A calendar part is used outside its block.");
  return context;
}

interface CalendarParts {
  props: CalendarSetup;
  frame: ReturnType<typeof useCalendarFrame>;
  state: ReturnType<typeof useCalendarFilterState>;
  source: CalendarDataSource;
  save: CalendarSaving;
  shown: ReturnType<typeof useCalendarOccurrences>;
  resources: ReturnType<typeof useCalendarResources>;
  interactions: ReturnType<typeof useCalendarInteractions>;
  drag: CalendarDragController;
  focusedKey: Ref<string | null>;
  live: ReturnType<typeof useLiveMessage>;
  text: TextOf;
}

function navigationParts(navigation: CalendarNavigation) {
  return {
    views: navigation.views,
    view: navigation.view,
    pickedViewId: navigation.pickedViewId,
    setView: navigation.setView,
    anchor: navigation.anchor,
    range: navigation.range,
    today: navigation.today,
    go: navigation.go,
    goToday: navigation.goToday,
    goTo: navigation.goTo,
    now: navigation.now,
  };
}

function buildContext(parts: CalendarParts): CalendarContext {
  const { frame, state, source, save, shown, resources, interactions, live } =
    parts;
  return markRaw({
    componentId: parts.props.componentId,
    pageId: parts.props.pageId,
    options: frame.options,
    format: frame.format,
    ...navigationParts(frame.navigation),
    ...frame.layout,
    loading: source.isLoading,
    error: source.error,
    windowFailed: source.windowFailed,
    refresh: source.refresh,
    hasData: source.hasData,
    categories: source.categories,
    ...shown,
    ...resources,
    hiddenCategories: state.hiddenCategories,
    toggleCategory: state.toggleCategory,
    search: state.search,
    quickFilterValues: state.quickFilterValues,
    drag: parts.drag,
    apply: save.apply,
    stagedSave: save.stagedSave,
    lastRefusal: save.lastRefusal,
    editable: computed(() => isCalendarEditable(frame.raw)),
    ...interactions,
    focusedKey: parts.focusedKey,
    text: parts.text,
    liveMessage: live.message,
    announce: live.announce,
  });
}

/** The live region's message: the period shown after each move. */
function useNavigationMessage({
  navigation,
  format,
}: ReturnType<typeof useCalendarFrame>) {
  const live = useLiveMessage();
  watch([navigation.anchor, navigation.pickedViewId], () =>
    live.announce(format.title.value),
  );
  return live;
}

function useConfirmedRemove(
  remove: (occurrence: CalendarOccurrence) => Promise<void>,
) {
  const confirmDelete = useConfirmDelete();
  return async (occurrence: CalendarOccurrence) => {
    if (await confirmDelete(occurrence.event)) await remove(occurrence);
  };
}

function useInteractionsPart(
  parts: Pick<
    CalendarParts,
    "props" | "frame" | "state" | "source" | "save" | "shown" | "text"
  > & {
    details: Ref<CalendarDetailsState | null>;
    isResourceEditable: (resourceId: string) => boolean;
  },
) {
  const {
    props,
    frame,
    state,
    source,
    save,
    shown,
    text,
    details,
    isResourceEditable,
  } = parts;
  const { raw, navigation, options } = frame;
  const interactions = useCalendarInteractions({
    raw,
    componentId: props.componentId,
    pageId: props.pageId,
    options,
    range: navigation.range,
    viewId: () => navigation.view.value.id,
    drawsWholeDays: () => navigation.view.value.type === "year",
    today: navigation.today,
    now: navigation.now,
    format: frame.format,
    occurrences: shown.occurrences,
    newEventCategory: () =>
      source.categories.value.find(
        (category) =>
          category.editable !== false &&
          !state.hiddenCategories.value.has(category.id),
      )?.id,
    isResourceEditable,
    isSettled: () => source.hasData.value && !source.isLoading.value,
    apply: save.apply,
    refresh: source.refresh,
    text,
    details,
  });
  useCalendarPropose({
    raw,
    routeParams: () => props.routeParams,
    timeZone: () => options.value.timeZone,
    canCreate: () => options.value.canCreate,
    goTo: navigation.goTo,
    openNew: interactions.openNew,
    text,
  });
  watch(shown.occurrences, (list) => {
    const loaded = source.isLoading.value
      ? undefined
      : new Set(save.overlay.value.events.map((event) => event.id));
    interactions.details.value = followRefresh(
      interactions.details.value,
      list,
      loaded,
    );
  });
  return interactions;
}

/**
 * The Calendar block's state and behaviour, provided to its parts
 * (`useCalendarContext()`): the views and the range around the anchor day, in
 * the calendar's zone; the events read from `fetchUrl`, normalized into
 * occurrences (series expanded, changes not written laid over them) and
 * filtered by the legend, the search and the quickFilters; editing through the
 * save core; the drags; the details; the URL state and the keyboard.
 * `watchKey` is the state of the block's watch actions: a change reads the
 * events again.
 */
export function useCalendar(
  props: CalendarSetup,
  watchKey: () => string = () => "",
): CalendarContext {
  const { t } = useI18n();
  const { processText } = useComposedText();
  const text: TextOf = (value) =>
    value === undefined || value === "" ? "" : processText(value);
  const frame = useCalendarFrame(props, text);
  const live = useNavigationMessage(frame);
  const { raw, navigation, options } = frame;

  const state = useCalendarFilterState({
    raw,
    componentId: props.componentId,
    initial: frame.initialUrl,
    pickedViewId: navigation.pickedViewId,
    anchor: navigation.anchor,
    defaultViewId: navigation.defaultViewId,
    defaultDay: navigation.defaultDay,
  });
  const source = useCalendarData({
    raw,
    routeParams: () => props.routeParams,
    range: navigation.range,
    view: navigation.view,
    timeZone: () => options.value.timeZone,
    search: state.search,
    quickFilterValues: state.quickFilterValues,
    watchKey,
    isReady: () => frame.layout.isMeasured.value,
  });
  const details = ref<CalendarDetailsState | null>(null);
  const save = useCalendarSave({
    raw,
    options,
    routeParams: () => props.routeParams,
    source,
    range: navigation.range,
    view: navigation.view,
    format: frame.format,
    details,
  });
  const shown = useCalendarOccurrences({
    options,
    range: navigation.range,
    source,
    overlay: save.overlay,
    quickFilters: raw.quickFilters ?? [],
    search: state.search,
    quickFilterValues: state.quickFilterValues,
    hiddenCategories: state.hiddenCategories,
    now: navigation.now,
  });
  const resources = useCalendarResources({
    resources: source.resources,
    resourceGroups: source.resourceGroups,
    view: navigation.view,
    occurrences: shown.occurrences,
  });
  const isResourceEditable = (id: string) =>
    source.resources.value.find((resource) => resource.id === id)?.editable !==
    false;
  const interactions = useInteractionsPart({
    props,
    frame,
    state,
    source,
    save,
    shown,
    text,
    details,
    isResourceEditable,
  });
  const drag = useCalendarDrag({
    options,
    view: navigation.view,
    range: navigation.range,
    apply: save.apply,
    createAt: interactions.createAt,
    isResourceEditable,
    format: frame.format,
    t: (key, params) => t(key, params ?? {}),
  });

  const focusedKey = ref<string | null>(null);
  const confirmRemove = useConfirmedRemove(interactions.remove);
  useCalendarShortcuts({
    root: frame.layout.rootEl,
    views: () => navigation.views.value,
    occurrences: () => shown.occurrences.value,
    focusedKey,
    goToday: navigation.goToday,
    go: navigation.go,
    setView: navigation.setView,
    createNew: interactions.createNew,
    remove: (occurrence) => detach(confirmRemove(occurrence)),
    isStaged: () => save.stagedSave.value !== null,
    save: () => {
      const staged = save.stagedSave.value;
      if (staged) detach(staged.requestSave());
    },
    shortcutLetters: interactions.shortcutLetters,
    runShortcut: interactions.runShortcut,
  });

  const context = buildContext({
    props,
    frame,
    state,
    source,
    save,
    shown,
    resources,
    interactions,
    drag,
    focusedKey,
    live,
    text,
  });
  provide(CALENDAR_CONTEXT, context);
  return context;
}
