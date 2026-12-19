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
import type { CalendarOptions } from "./calendarModel";
import {
  calendarViewDefaults,
  resolveCalendarViews,
  type CalendarViewLabelSource,
} from "./calendarRange";
import {
  CALENDAR_COMPACT_BELOW,
  resolveCalendarOptions,
} from "./calendarOptions";
import {
  createCalendarFormat,
  type CalendarFormatSettings,
} from "./calendarFormat";
import { isTimeZone } from "./calendarTime";
import { useCalendarNavigation } from "./useCalendarNavigation";
import { readInitialCalendarUrl } from "./useCalendarFilterState";

/** What the block hands `useCalendar`: its options and where it stands. */
export interface CalendarSetup extends CalendarOptions {
  componentId: string;
  pageId: string;
  routeParams?: Record<string, string>;
}

/** A text of the block as the reader reads it, empty for none. */
export type TextOf = (value: BlockText | undefined) => string;

function useReaderSettings(raw: CalendarOptions) {
  const preferences = useUserRegionalPreferences();
  const { locale } = useI18n();
  const timeZone = computed(() => {
    const zone = raw.time?.zone;
    return isTimeZone(zone) ? zone : preferences.timeZone.value;
  });
  const weekStartsOn = computed(
    () => raw.time?.weekStartsOn ?? preferences.weekStartsOn.value,
  );
  const formatSettings = computed<CalendarFormatSettings>(() => ({
    locale: regionalFormatLocale(locale.value),
    timeZone: timeZone.value,
    hourCycle: preferences.timeFormat.value,
  }));
  return { timeZone, weekStartsOn, formatSettings };
}

function useViewLabel(text: TextOf) {
  const { t } = useI18n();
  return (view: CalendarViewLabelSource) => {
    if (view.label !== undefined) return text(view.label);
    const key = `dms.calendar.views.${view.type}`;
    const label = t(key);
    return label === key ? view.type : label;
  };
}

function useCalendarLayout() {
  const rootEl = ref<HTMLElement | null>(null);
  const { width } = useElementSize(rootEl);
  const compact = computed(
    () => width.value > 0 && width.value < CALENDAR_COMPACT_BELOW,
  );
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
export function useCalendarFrame(props: CalendarSetup, text: TextOf) {
  const raw: CalendarOptions = props;
  const reader = useReaderSettings(raw);
  const layout = useCalendarLayout();
  const labelOf = useViewLabel(text);
  const viewIds = resolveCalendarViews(
    raw.views,
    calendarViewDefaults(raw),
    labelOf,
  ).map((view) => view.id);
  const initialUrl = readInitialCalendarUrl(raw, props.componentId, viewIds, {
    view: "",
    date: "",
    search: "",
    quickFilters: {},
    hidden: [],
  });
  const navigation = useCalendarNavigation({
    raw,
    timeZone: () => reader.timeZone.value,
    weekStartsOn: () => reader.weekStartsOn.value,
    compact: layout.compact,
    labelOf,
    initialViewId: initialUrl.view || undefined,
    initialDay: initialUrl.date || undefined,
  });
  const options = computed(() =>
    resolveCalendarOptions(raw, navigation.view.value, {
      timeZone: reader.timeZone.value,
      weekStartsOn: reader.weekStartsOn.value,
    }),
  );
  const format = createCalendarFormat({
    settings: () => reader.formatSettings.value,
    period: () => ({
      view: navigation.view.value,
      range: navigation.range.value,
      anchor: navigation.anchor.value,
    }),
  });
  return { raw, reader, layout, initialUrl, navigation, options, format };
}
