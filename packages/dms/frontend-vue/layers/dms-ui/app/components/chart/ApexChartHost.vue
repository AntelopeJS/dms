<script setup lang="ts">
import {
  isBigint,
  isBoolean,
  isFunction,
  isNull,
  isNumber,
  isObject,
  isString,
  isSymbol,
  isUndefined,
} from "../../../../dms-core/app/utils/type-check";
import {
  computed,
  defineAsyncComponent,
  markRaw,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  toRaw,
  watch,
  type Component,
} from "vue";
import type { VueApexChartsComponentMethods } from "vue3-apexcharts";
import type { RawOptionSection } from "../../build/composables/chart/apexRawOptions";
import { ensureApexLocale } from "../../composables/chart/apexLocales";
import {
  cutRadiusAtLayout,
  requestedRadius,
  roundedKindOf,
  type RadiusFitState,
} from "../../build/composables/chart/apexBarRadius";

interface Props {
  apexType: string;
  height: number | string;
  options: RawOptionSection;
  series: unknown;
}

interface Emits {
  /** Apex has drawn the chart: the caller's placeholder can go. */
  (event: "drawn"): void;
}

/** The ApexCharts instance the wrapper exposes as `chart`. */
interface ApexCore {
  /**
   * Apex's (debounced) redraw at the container width, the one its parent
   * resize observer starts. Unlike its window resize handler it does not
   * read `chart.redrawOnWindowResize`, which only opts out of window resizes.
   */
  _windowResize: () => void;
  /** Shows the series hidden from the legend again, on the next draw when told not to update. */
  resetSeries: (shouldUpdateChart: boolean) => void;
  updateOptions: VueApexChartsComponentMethods["updateOptions"];
  /** Apex's state: `animationEnded` is false while the chart is animating. */
  w: RadiusFitState & {
    globals: { animationEnded: boolean; series: unknown[] };
  };
}

interface ApexChartInstance {
  chart: ApexCore | null;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const REDRAW_PATHS = false;
const ANIMATE = true;
const UPDATE_SYNCED_CHARTS = false;
const WIDTH_TOLERANCE_PX = 1;

const { locale } = useI18n();

const ApexChart = defineAsyncComponent<Component>(async () => {
  const [mod] = await Promise.all([
    import("vue3-apexcharts"),
    import("apexcharts"),
    ensureApexLocale(locale.value),
  ]);
  return mod.default ?? mod;
});

/** The language Apex holds the month names of, which a chart reads once: when it is drawn. */
const loadedLocale = ref(locale.value);
watch(locale, async (next) => {
  await ensureApexLocale(next);
  if (locale.value === next) loadedLocale.value = next;
});

const hostRef = ref<HTMLElement | null>(null);
const chartRef = ref<ApexChartInstance | null>(null);
let hostResizes: ResizeObserver | undefined;

onMounted(() => {
  void ensureApexLocale(locale.value).catch(() => undefined);
  if (!hostRef.value) return;
  hostResizes = new ResizeObserver(redrawIfResizedWhileIdle);
  hostResizes.observe(hostRef.value);
});

onBeforeUnmount(() => {
  hostResizes?.disconnect();
});

type ApexFunction = typeof isFunction extends (
  value: unknown,
) => value is infer F
  ? F
  : never;

/** A value Apex is handed: its options and series, formatters and dates included. */
type ApexInput =
  | string
  | number
  | boolean
  | bigint
  | symbol
  | null
  | undefined
  | Date
  | ApexFunction
  | ApexInput[]
  | { [key: string]: ApexInput };

function isApexLeaf(
  value: unknown,
): value is Exclude<ApexInput, ApexInput[] | { [key: string]: ApexInput }> {
  return (
    isString(value) ||
    isNumber(value) ||
    isBoolean(value) ||
    isBigint(value) ||
    isSymbol(value) ||
    isNull(value) ||
    isUndefined(value) ||
    isFunction(value) ||
    value instanceof Date
  );
}

/**
 * A plain, non-reactive copy of a value handed to Apex. Apex writes into the
 * series and options it is given, and the wrapper deep-watches its `series`
 * prop: a reactive series (fetched data, a card's reactive context) turns
 * each of Apex's own writes into another update, until Vue gives up with
 * "Maximum recursive updates". A copy Apex may scribble on, marked raw so the
 * deep watcher only reacts to a new series, breaks that loop. Functions
 * (formatters, event handlers) and dates are kept as they are.
 */
function toApexInput(value: unknown): ApexInput {
  if (isApexLeaf(value)) return value;
  const copy: { [key: string]: ApexInput } = {};
  if (isObject(value)) {
    const raw = toRaw(value);
    if (Array.isArray(raw)) return raw.map((entry) => toApexInput(entry));
    for (const [key, entry] of Object.entries(raw)) {
      copy[key] = toApexInput(entry);
    }
  }
  return copy;
}

function markedRaw(copy: ApexInput): ApexInput {
  return isObject(copy) ? markRaw(copy) : copy;
}

/**
 * Per-series stroke widths that read as the widest one in arithmetic. The
 * ApexCharts radar sizes its polygons with `radius - stroke.width`, which is
 * `NaN` for a list of two widths or more, and draws nothing.
 */
function readWidthsAsWidest(input: ApexInput): ApexInput {
  const stroke = isObject(input) && "stroke" in input ? input.stroke : null;
  if (!stroke || !isObject(stroke) || !("width" in stroke)) return input;
  const widths = stroke.width;
  if (Array.isArray(widths)) {
    Object.defineProperty(widths, "valueOf", {
      value: () => Math.max(...widths.map(Number)),
    });
  }
  return input;
}

/**
 * The options handed to Apex, its parent resize observer off. That observer
 * redraws on any change of the host's size, height included, and a circular
 * chart changes the height itself: Apex draws it at its configured height,
 * then fits its box to the ring and legend, and the redraw that resize starts
 * draws it at the configured height again. The donut redraws every 150ms or
 * so for as long as the page is open, and a screenshot taken mid-redraw
 * shows the ring off centre. The host redraws on width changes instead.
 *
 * Apex skips an update that its own defaults leave as it was given. It always
 * completes a Y axis, so one is always given, empty when `options` sets none.
 */
function optionsInput(added: Props["options"] = {}): ApexInput {
  const { options } = props;
  const chart = isObject(options.chart) ? options.chart : {};
  const input = toApexInput({
    ...options,
    ...added,
    yaxis: options.yaxis ?? [],
    chart: { ...chart, redrawOnParentResize: false },
  });
  return markedRaw(readWidthsAsWidest(input));
}

/**
 * The wrapper redraws once for new options and once more for new series, so
 * its props hold the first drawing only: later ones reach Apex as one update.
 */
const firstOptions = shallowRef(optionsInput());
const firstSeries = shallowRef(markedRaw(toApexInput(props.series ?? [])));

function pushWithoutGroupBroadcast(chart: ApexCore, update: ApexInput): void {
  void chart
    .updateOptions(update, REDRAW_PATHS, ANIMATE, UPDATE_SYNCED_CHARTS)
    .catch(() => undefined);
}

function axisTypeOf(options: Props["options"]) {
  const xaxis = options.xaxis;
  return isObject(xaxis) && !isNull(xaxis) ? xaxis.type : undefined;
}

/**
 * What a chart is drawn anew for, rather than updated: its type, its height,
 * the type of its X axis and the language of its dates. Apex merges an update
 * into the options it holds, and an option the update no longer sets stays. A
 * category axis drawing calendar buckets carries its own label and tooltip
 * formatters, which a datetime axis would keep writing raw timestamps with,
 * and the reverse leaves Apex's datetime state behind.
 */
const drawingKey = computed(() =>
  [
    props.apexType,
    props.height,
    axisTypeOf(props.options),
    loadedLocale.value,
  ].join(),
);

watch(
  [() => props.options, () => props.series, drawingKey],
  ([, series, key], [, previousSeries, previousKey]) => {
    const chart = chartRef.value?.chart;
    if (!chart || key !== previousKey) {
      firstOptions.value = optionsInput();
      firstSeries.value = markedRaw(toApexInput(series ?? []));
      return;
    }
    if (series === previousSeries) {
      pushWithoutGroupBroadcast(chart, optionsInput());
      return;
    }
    chart.resetSeries(false);
    pushWithoutGroupBroadcast(chart, optionsInput({ series: series ?? [] }));
  },
);

/**
 * Apex does not clamp a corner radius to the shape it rounds: a design
 * system's pill radius, a narrow column or a short cell would draw broken
 * paths. The radius is cut to half the bar, or half the cell's shorter side,
 * as Apex lays them out.
 */
function cutCornerRadius(chart: ApexCore): void {
  const kind = roundedKindOf(props.apexType);
  if (kind === undefined) return;
  cutRadiusAtLayout(kind, chart.w, () => requestedRadius(props.options, kind));
}

function isDrawnAtStaleWidth(host: HTMLElement): boolean {
  const svg = host.querySelector("svg.apexcharts-svg");
  if (!svg) return false;
  const drawnWidth = svg.getBoundingClientRect().width;
  const hostWidth = host.getBoundingClientRect().width;
  return Math.abs(drawnWidth - hostWidth) > WIDTH_TOLERANCE_PX;
}

/**
 * Apex drops its container's resizes while an animation runs, so a sidebar
 * collapsed or expanded during one leaves the chart at its old width, past
 * its card when the container shrank, until the next window resize. Once the
 * animation is over, a chart drawn at another width than its host redraws.
 */
function redrawIfResizedWhileAnimating() {
  const host = hostRef.value;
  const chart = chartRef.value?.chart;
  if (!host || !chart || !isDrawnAtStaleWidth(host)) return;
  chart._windowResize();
}

/**
 * Whether Apex will report the end of the chart's animation. It does so from
 * the line of the last series, which has none when its only point is its last.
 */
function reportsAnimationEnd({ w }: ApexCore): boolean {
  const last = `.apexcharts-series[rel="${w.globals.series.length}"]`;
  return !hostRef.value?.querySelector(
    `${last}:not(:has(> path)) > .apexcharts-series-markers-wrap`,
  );
}

/**
 * The host's own resize observer, in place of Apex's: a chart drawn at
 * another width than its host redraws, and a change of height alone, such as
 * the one a circular chart makes when it fits its box, redraws nothing. While
 * an animation runs the redraw waits for its end, if Apex reports it.
 */
function redrawIfResizedWhileIdle() {
  const chart = chartRef.value?.chart;
  if (!chart) return;
  if (!chart.w.globals.animationEnded && reportsAnimationEnd(chart)) return;
  redrawIfResizedWhileAnimating();
}
</script>

<template>
  <div ref="hostRef" class="dms-apex">
    <ApexChart
      :key="drawingKey"
      ref="chartRef"
      :type="apexType"
      :height="height"
      :options="firstOptions"
      :series="firstSeries"
      @before-mount="cutCornerRadius"
      @mounted="emit('drawn')"
      @updated="emit('drawn')"
      @animation-end="redrawIfResizedWhileAnimating"
    />
  </div>
</template>

<style>
/* Apex renders its tooltip and legend as plain DOM: they are restyled here
   as the v2 menu surface (mono eyebrow title, mono values, keys rounded by
   the design system's chart marker radius).
   The doubled class outranks Apex's injected light-theme rules. */
.dms-apex .apexcharts-tooltip.apexcharts-tooltip {
  min-width: calc(var(--spacing) * 37.5);
  padding: calc(var(--spacing) * 2) 0 calc(var(--spacing) * 1.5);
  border: var(--border-width-thin) solid var(--ui-border-accented);
  border-radius: calc(var(--ui-radius) * 1.5);
  background: var(--ui-bg);
  box-shadow: var(--shadow-lg);
  color: var(--ui-text);
  font-size: var(--text-xs);
}
.dms-apex .apexcharts-tooltip.apexcharts-tooltip .apexcharts-tooltip-title {
  margin: 0;
  padding: 0 calc(var(--spacing) * 2.5) calc(var(--spacing) * 1);
  border: 0;
  background: transparent;
  color: var(--ui-text-dimmed);
  font-family: var(--dms-chart-font) !important;
  font-size: var(--text-2xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: var(--tracking-widest);
  text-transform: uppercase;
}
.dms-apex
  .apexcharts-tooltip.apexcharts-tooltip
  .apexcharts-tooltip-series-group {
  gap: calc(var(--spacing) * 2);
  padding: 0 calc(var(--spacing) * 2.5);
}
.dms-apex .apexcharts-tooltip.apexcharts-tooltip .apexcharts-tooltip-y-group {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: calc(var(--spacing) * 3.5);
  padding: calc(var(--spacing) * 0.5) 0;
}
.dms-apex
  .apexcharts-tooltip.apexcharts-tooltip
  .apexcharts-tooltip-text-y-label {
  color: var(--ui-text-muted);
}
.dms-apex
  .apexcharts-tooltip.apexcharts-tooltip
  .apexcharts-tooltip-text-y-value {
  margin-left: 0;
  color: var(--ui-text-highlighted);
  font-family: var(--dms-chart-font) !important;
  font-size: var(--text-md);
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
}
.dms-apex .apexcharts-tooltip.apexcharts-tooltip .apexcharts-tooltip-marker {
  width: calc(var(--spacing) * 2);
  height: calc(var(--spacing) * 2);
  margin: 0;
  flex: none;
  border-radius: var(--dms-chart-marker-radius);
  background: currentColor;
}
.dms-apex
  .apexcharts-tooltip.apexcharts-tooltip
  .apexcharts-tooltip-marker::before {
  content: none;
}
.dms-apex
  .apexcharts-series:not(:has(> path))
  > .apexcharts-series-markers-wrap {
  opacity: 1;
}
/* Donut centre label as a mono eyebrow (Apex has no text-transform). */
.dms-apex .apexcharts-pie .apexcharts-datalabel-label {
  letter-spacing: var(--tracking-widest);
  text-transform: uppercase;
}
.dms-apex .apexcharts-legend-text {
  color: var(--ui-text-muted) !important;
}
.dms-apex .apexcharts-legend-marker {
  margin-right: calc(var(--spacing) * 1.5);
  overflow: hidden;
  border-radius: var(--dms-chart-marker-radius);
}
</style>
