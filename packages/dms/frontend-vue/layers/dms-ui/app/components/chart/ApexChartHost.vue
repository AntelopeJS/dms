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
  barRadiusToRedraw,
  liveCorner,
  requestedRadius,
  roundedKindOf,
  withBearableRadius,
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
  /** Redraws the chart from its live configuration, as Apex's own updates end by doing. */
  update: () => Promise<ApexCore>;
  /**
   * Apex's state: `animationEnded` is false while the chart is animating, and
   * the laid-out sizes of its bars and cells and the radius they were drawn
   * with are known once it has drawn. `resized` and `dataChanged` are what
   * its own resize redraw sets for a redraw that animates nothing.
   */
  w: RadiusFitState & {
    globals: {
      animationEnded: boolean;
      resized: boolean;
      dataChanged: boolean;
    };
  };
}

interface ApexChartInstance {
  chart: ApexCore | null;
  updateOptions: VueApexChartsComponentMethods["updateOptions"];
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

const hostRef = ref<HTMLElement | null>(null);
const chartRef = ref<ApexChartInstance | null>(null);
let hostResizes: ResizeObserver | undefined;
/** Size in px of one bar or heatmap cell in the layout Apex drew last, which its radius is cut to. */
let drawnCornerSize: number | undefined;
/** The size and requested radius the radius was last cut for. */
let fittedFor: { size: number; requested: number } | undefined;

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
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Recursive copy of the untyped Props.series and RawOptionSection values: each nested value it walks is only known once isApexLeaf, Array.isArray or isObject classifies it.
function toApexInput(value: unknown): ApexInput {
  const raw = toRaw(value);
  if (isApexLeaf(raw)) return raw;
  if (Array.isArray(raw)) {
    return raw.map((entry) => toApexInput(entry));
  }
  const copy: { [key: string]: ApexInput } = {};
  if (isObject(raw)) {
    for (const [key, entry] of Object.entries(raw)) {
      copy[key] = toApexInput(entry);
    }
  }
  return copy;
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- Takes Props.series, which the component declares unknown, and the RawOptionSection options, and hands both to toApexInput.
function rawApexInput(value: unknown): ApexInput {
  const copy = toApexInput(value);
  return isObject(copy) ? markRaw(copy) : copy;
}

const apexSeries = computed(() => rawApexInput(props.series ?? []));

/**
 * The options handed to Apex, its parent resize observer off. That observer
 * redraws on any change of the host's size, height included, and a circular
 * chart changes the height itself: Apex draws it at its configured height,
 * then fits its box to the ring and legend, and the redraw that resize starts
 * draws it at the configured height again. The donut redraws every 150ms or
 * so for as long as the page is open, and a screenshot taken mid-redraw
 * shows the ring off centre. The host redraws on width changes instead.
 */
function apexOptions(options: Props["options"]): ApexInput {
  const chart = isObject(options.chart) ? options.chart : {};
  return rawApexInput({
    ...withBearableRadius(
      options,
      roundedKindOf(props.apexType),
      drawnCornerSize,
    ),
    chart: { ...chart, redrawOnParentResize: false },
  });
}

const pinnedOptions = shallowRef<ApexInput>(apexOptions(props.options));

function pushOptionsWithoutGroupBroadcast(
  instance: ApexChartInstance,
  next: Props["options"],
): void {
  void instance
    .updateOptions(
      apexOptions(next),
      REDRAW_PATHS,
      ANIMATE,
      UPDATE_SYNCED_CHARTS,
    )
    .catch(() => undefined);
}

function axisTypeOf(options: Props["options"]) {
  const xaxis = options.xaxis;
  return isObject(xaxis) && !isNull(xaxis) ? xaxis.type : undefined;
}

/**
 * Apex merges an update into the options it holds: an option the update no
 * longer sets stays. A category axis drawing calendar buckets carries its own
 * label and tooltip formatters, which a datetime axis would keep writing raw
 * timestamps with (and the reverse leaves Apex's datetime state behind), so a
 * chart whose X axis changes type is drawn anew rather than updated.
 */
const axisType = computed(() => String(axisTypeOf(props.options) ?? ""));

watch(
  () => props.options,
  (next, previous) => {
    const instance = chartRef.value;
    if (!instance || axisTypeOf(next) !== axisTypeOf(previous)) {
      pinnedOptions.value = apexOptions(next);
      return;
    }
    pushOptionsWithoutGroupBroadcast(instance, next);
  },
);

function onDrawn() {
  fitCornerRadius();
  emit("drawn");
}

/**
 * Apex does not clamp a corner radius to the shape it rounds, so once it has
 * laid the bars or heatmap cells out the radius is cut to half the bar, or to
 * half the cell's shorter side, and the chart redrawn when that is not what it
 * drew (a design system's pill radius, a narrow column, a short cell). The
 * redraw fires `updated` again and stops there: it draws what it was told.
 * A pair of size and requested radius is cut once. With `responsive` options
 * Apex rebuilds its configuration from the initial one, the requested radius
 * included, on every redraw, and a cut that is redone on each of them would
 * never end.
 *
 * It sets the radius on Apex's live configuration and redraws from it:
 * Apex 4.7's `updateOptions` merges options of this size and then skips the
 * redraw as "identical" to the update it has just recorded. The redraw is
 * flagged as Apex flags its own resize redraw, so it paints the final paths
 * and leaves `animationEnded` true: a redraw that still animates but is told
 * not to never reports its end, and the host's resize redraw waits for it.
 */
function fitCornerRadius(): void {
  const chart = chartRef.value?.chart;
  const kind = roundedKindOf(props.apexType);
  const requested =
    kind === undefined ? undefined : requestedRadius(props.options, kind);
  if (!chart || kind === undefined || requested === undefined) return;
  const corner = liveCorner(kind, chart.w);
  if (!corner) return;
  const { size } = corner;
  drawnCornerSize = size;
  if (fittedFor?.size === size && fittedFor.requested === requested) return;
  const radius = barRadiusToRedraw(requested, corner.drawn, size);
  if (radius === undefined) return;
  fittedFor = { size, requested };
  corner.set(radius);
  chart.w.globals.resized = true;
  chart.w.globals.dataChanged = false;
  void chart.update().catch(() => undefined);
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
 * The host's own resize observer, in place of Apex's: a chart drawn at
 * another width than its host redraws, and a change of height alone, such as
 * the one a circular chart makes when it fits its box, redraws nothing. While
 * an animation runs the redraw waits for its end.
 */
function redrawIfResizedWhileIdle() {
  if (chartRef.value?.chart?.w.globals.animationEnded !== true) return;
  redrawIfResizedWhileAnimating();
}
</script>

<template>
  <div ref="hostRef" class="dms-apex">
    <ApexChart
      :key="axisType"
      ref="chartRef"
      :type="apexType"
      :height="height"
      :options="pinnedOptions"
      :series="apexSeries"
      @mounted="onDrawn"
      @updated="onDrawn"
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
