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
import { useConfirmDelete } from "./useAgendaDetails";
import { followRefresh } from "./agendaDetailsSync";
import type {
  AgendaContext,
  AgendaDetailsState,
  AgendaOccurrence,
} from "./agendaModel";
import type { AgendaDragController } from "./agendaDragModel";
import { useAgendaDrag } from "./useAgendaDrag";
import {
  useAgendaFrame,
  type AgendaSetup,
  type TextOf,
} from "./useAgendaFrame";
import { isAgendaEditable } from "./agendaOptions";
import type { AgendaNavigation } from "./useAgendaNavigation";
import { useAgendaData, type AgendaDataSource } from "./useAgendaData";
import {
  useAgendaSave,
  useLiveMessage,
  type AgendaSaving,
} from "./useAgendaSave";
import { useAgendaFilterState } from "./useAgendaFilterState";
import { useAgendaInteractions } from "./useAgendaInteractions";
import { useAgendaOccurrences } from "./useAgendaOccurrences";
import { useAgendaResources } from "./useAgendaResources";
import { useAgendaShortcuts } from "./agendaShortcuts";
import { detach } from "../detach";
import { useAgendaPropose } from "./useAgendaPropose";

const AGENDA_CONTEXT: InjectionKey<AgendaContext> = Symbol.for("dms-agenda");

/** The context of the agenda a part sits in (`useAgenda` provides it). */
export function useAgendaContext(): AgendaContext {
  const context = inject(AGENDA_CONTEXT);
  if (!context) throw new Error("An agenda part is used outside its block.");
  return context;
}

interface AgendaParts {
  props: AgendaSetup;
  frame: ReturnType<typeof useAgendaFrame>;
  state: ReturnType<typeof useAgendaFilterState>;
  source: AgendaDataSource;
  save: AgendaSaving;
  shown: ReturnType<typeof useAgendaOccurrences>;
  resources: ReturnType<typeof useAgendaResources>;
  interactions: ReturnType<typeof useAgendaInteractions>;
  drag: AgendaDragController;
  focusedKey: Ref<string | null>;
  live: ReturnType<typeof useLiveMessage>;
  text: TextOf;
}

function navigationParts(navigation: AgendaNavigation) {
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

function buildContext(parts: AgendaParts): AgendaContext {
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
    calendars: source.calendars,
    ...shown,
    ...resources,
    hiddenCalendars: state.hiddenCalendars,
    toggleCalendar: state.toggleCalendar,
    search: state.search,
    facetValues: state.facetValues,
    drag: parts.drag,
    apply: save.apply,
    stagedSave: save.stagedSave,
    lastRefusal: save.lastRefusal,
    editable: computed(() => isAgendaEditable(frame.raw)),
    ...interactions,
    focusedKey: parts.focusedKey,
    text: parts.text,
    liveMessage: live.message,
    announce: live.announce,
  });
}

function useConfirmedRemove(
  remove: (occurrence: AgendaOccurrence) => Promise<void>,
) {
  const confirmDelete = useConfirmDelete();
  return async (occurrence: AgendaOccurrence) => {
    if (await confirmDelete(occurrence.event)) await remove(occurrence);
  };
}

function useInteractionsPart(
  parts: Pick<
    AgendaParts,
    "props" | "frame" | "state" | "source" | "save" | "shown" | "text"
  > & {
    details: Ref<AgendaDetailsState | null>;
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
  const interactions = useAgendaInteractions({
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
    newEventCalendar: () =>
      source.calendars.value.find(
        (calendar) => !state.hiddenCalendars.value.has(calendar.id),
      )?.id,
    isResourceEditable,
    isSettled: () => source.hasData.value && !source.isLoading.value,
    apply: save.apply,
    refresh: source.refresh,
    text,
    details,
  });
  useAgendaPropose({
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
      : new Set(source.data.value.events.map((event) => event.id));
    interactions.details.value = followRefresh(
      interactions.details.value,
      list,
      loaded,
    );
  });
  return interactions;
}

/**
 * The FullAgenda block's state and behaviour, provided to its parts
 * (`useAgendaContext()`): the views and the range around the anchor day, in
 * the agenda's zone; the events read from `fetchUrl`, normalized into
 * occurrences (series expanded, changes not written laid over them) and
 * filtered by the legend, the search and the facets; editing through the
 * save core; the drags; the details; the URL state and the keyboard.
 * `watchKey` is the state of the block's watch actions: a change reads the
 * events again.
 */
export function useAgenda(
  props: AgendaSetup,
  watchKey: () => string = () => "",
): AgendaContext {
  const { t } = useI18n();
  const { processText } = useComposedText();
  const text: TextOf = (value) =>
    value === undefined || value === "" ? "" : processText(value);
  const live = useLiveMessage();
  const frame = useAgendaFrame(props, text);
  const { raw, navigation, options } = frame;

  const state = useAgendaFilterState({
    raw,
    componentId: props.componentId,
    initial: frame.initialUrl,
    pickedViewId: navigation.pickedViewId,
    anchor: navigation.anchor,
    defaultViewId: navigation.defaultViewId,
    defaultDay: navigation.defaultDay,
  });
  const source = useAgendaData({
    raw,
    routeParams: () => props.routeParams,
    range: navigation.range,
    view: navigation.view,
    timeZone: () => options.value.timeZone,
    search: state.search,
    facetValues: state.facetValues,
    watchKey,
    isReady: () => frame.layout.isMeasured.value,
  });
  const details = ref<AgendaDetailsState | null>(null);
  const save = useAgendaSave({
    raw,
    options,
    routeParams: () => props.routeParams,
    source,
    range: navigation.range,
    view: navigation.view,
    format: frame.format,
    details,
  });
  const shown = useAgendaOccurrences({
    options,
    range: navigation.range,
    source,
    overlay: save.overlay,
    facets: raw.facets ?? [],
    search: state.search,
    facetValues: state.facetValues,
    hiddenCalendars: state.hiddenCalendars,
    now: navigation.now,
  });
  const resources = useAgendaResources({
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
  const drag = useAgendaDrag({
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
  useAgendaShortcuts({
    root: frame.layout.rootEl,
    views: () => navigation.views.value,
    occurrences: () => shown.occurrences.value,
    focusedKey,
    goToday: navigation.goToday,
    go: navigation.go,
    setView: navigation.setView,
    createNew: interactions.createNew,
    remove: (occurrence) => void confirmRemove(occurrence),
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
  provide(AGENDA_CONTEXT, context);
  return context;
}
