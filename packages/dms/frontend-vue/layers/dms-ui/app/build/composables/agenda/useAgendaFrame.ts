import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref,
} from "vue";
import { useElementSize } from "@vueuse/core";
import { useUserRegionalPreferences } from "#dms-core/app/composables/user/useUserRegionalPreferences";
import { regionalFormatLocale } from "#dms-core/app/utils/regional";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type { AgendaView } from "../../../types/full-agenda.generated";
import type { FullAgendaOptions } from "./agendaModel";
import { resolveAgendaViews } from "./agendaRange";
import { AGENDA_COMPACT_BELOW, resolveAgendaOptions } from "./agendaOptions";
import { createAgendaFormat, type AgendaFormatSettings } from "./agendaFormat";
import { isTimeZone } from "./agendaTime";
import { useAgendaNavigation } from "./useAgendaNavigation";
import { readInitialAgendaUrl } from "./useAgendaFilterState";
import { AGENDA_ROOT_ATTRIBUTE } from "./agendaShortcuts";

/** What the block hands `useAgenda`: its options and where it stands. */
export interface AgendaSetup extends FullAgendaOptions {
  componentId: string;
  pageId: string;
  routeParams?: Record<string, string>;
}

/** A text of the block as the reader reads it, empty for none. */
export type TextOf = (value: BlockText | undefined) => string;

/** The reader's zone, week start and clock, under the block's own. */
function useReaderSettings(raw: FullAgendaOptions) {
  const preferences = useUserRegionalPreferences();
  const { locale } = useI18n();
  const timeZone = computed(() =>
    isTimeZone(raw.timeZone) ? raw.timeZone : preferences.timeZone.value,
  );
  const weekStartsOn = computed(
    () => raw.weekStartsOn ?? preferences.weekStartsOn.value,
  );
  const formatSettings = computed<AgendaFormatSettings>(() => ({
    locale: regionalFormatLocale(locale.value),
    timeZone: timeZone.value,
    hourCycle: preferences.timeFormat.value,
  }));
  return { timeZone, weekStartsOn, formatSettings };
}

/** A view's label: its own, else its type's name. */
function useViewLabel(text: TextOf) {
  const { t } = useI18n();
  return (view: AgendaView) => {
    if (view.label !== undefined) return text(view.label);
    const key = `dms.agenda.views.${view.type}`;
    const label = t(key);
    return label === key ? view.type : label;
  };
}

/** The agenda's root: its width (the container's, not the window's), compact below {@link AGENDA_COMPACT_BELOW}. */
function useAgendaLayout() {
  const rootEl = ref<HTMLElement | null>(null);
  const { width } = useElementSize(rootEl);
  const compact = computed(
    () => width.value > 0 && width.value < AGENDA_COMPACT_BELOW,
  );
  watch(rootEl, (element) => element?.setAttribute(AGENDA_ROOT_ATTRIBUTE, ""));
  const sidebarOpen = ref(true);
  return {
    rootEl,
    width,
    compact,
    sidebarOpen,
    isMeasured: useMeasured(width),
  };
}

const MEASURE_WAIT_MS = 150;

/**
 * Whether the agenda knows its width. A server render, and the browser
 * hydrating it, read at once (they render the same view); a client
 * navigation waits for the root to be measured (or a moment, for a root
 * that is not shown), so a narrow container reads its compact view once,
 * not the wide one first.
 */
function useMeasured(width: Ref<number>): Ref<boolean> {
  const isMeasured = ref(typeof window === "undefined" || isDmsHydrating());
  if (isMeasured.value) return isMeasured;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = watch(width, (value) => {
    if (value > 0) isMeasured.value = true;
  });
  onMounted(() => {
    timer = setTimeout(() => (isMeasured.value = true), MEASURE_WAIT_MS);
  });
  onBeforeUnmount(() => {
    clearTimeout(timer);
    stop();
  });
  return isMeasured;
}

/** The views, the range and the resolved options, the URL read once. */
export function useAgendaFrame(props: AgendaSetup, text: TextOf) {
  const raw: FullAgendaOptions = props;
  const reader = useReaderSettings(raw);
  const layout = useAgendaLayout();
  const labelOf = useViewLabel(text);
  const viewIds = resolveAgendaViews(raw.views, raw, labelOf).map(
    (view) => view.id,
  );
  const initialUrl = readInitialAgendaUrl(raw, props.componentId, viewIds, {
    view: "",
    date: "",
    search: "",
    facets: {},
    hidden: [],
  });
  const navigation = useAgendaNavigation({
    raw,
    timeZone: () => reader.timeZone.value,
    weekStartsOn: () => reader.weekStartsOn.value,
    compact: layout.compact,
    labelOf,
    initialViewId: initialUrl.view || undefined,
    initialDay: initialUrl.date || undefined,
  });
  const options = computed(() =>
    resolveAgendaOptions(raw, navigation.view.value, {
      timeZone: reader.timeZone.value,
      weekStartsOn: reader.weekStartsOn.value,
    }),
  );
  const format = createAgendaFormat({
    settings: () => reader.formatSettings.value,
    period: () => ({
      view: navigation.view.value,
      range: navigation.range.value,
      anchor: navigation.anchor.value,
    }),
  });
  return { raw, reader, layout, initialUrl, navigation, options, format };
}
