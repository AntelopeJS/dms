import type { PeriodRequest } from "@antelopejs/interface-dms/period-request";
import { ownEntry } from "../../own-entry";
import {
  type Point,
  type ComparedPayload,
  type ChartCardPayload,
  type KpiCardPayload,
} from "./dashboard-types";
import { hashKey, deterministicRandom } from "./dashboard-data";
import {
  periodDays,
  periodSeed,
  type ValueRange,
  buildDailySeries,
} from "./dashboard-periods";
import { latencyPoints } from "./dashboard-latency";

interface SeriesPoints {
  data: Point[];
}

function totalOf(series: SeriesPoints): number {
  return series.data.reduce((acc, point) => acc + point.y, 0);
}

function deltaPercent(current: number, previous: number): number {
  if (!previous) return 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** The previous figure and the change, or nothing when not comparing. */
function comparedTo(current: number, previous?: number): ComparedPayload {
  if (previous === undefined) return {};
  return { previousValue: previous, delta: deltaPercent(current, previous) };
}

interface DailyMetric {
  seedOffset: number;
  range: ValueRange;
  comparisonRange: ValueRange;
}

const COMPARISON_SEED_OFFSET = 11;
const HOURS_PER_DAY = 24;

/**
 * The daily figures the period-bound cards read: a KpiCard and a ChartCard
 * naming the same metric total the same days, so they show the same figure.
 */
export const DAILY_METRICS = {
  revenue: {
    seedOffset: 0,
    range: { min: 550000, max: 950000 },
    comparisonRange: { min: 500000, max: 1100000 },
  },
  orders: {
    seedOffset: 34,
    range: { min: 60, max: 110 },
    comparisonRange: { min: 50, max: 120 },
  },
  customers: {
    seedOffset: 51,
    range: { min: 8, max: 30 },
    comparisonRange: { min: 6, max: 32 },
  },
  sessions: {
    seedOffset: 68,
    range: { min: 1800, max: 3200 },
    comparisonRange: { min: 1600, max: 3400 },
  },
} satisfies Record<string, DailyMetric>;

/** What one point of the period measures: a day, or an hour of it. */
function pointRange(
  { min, max }: ValueRange,
  { preset }: PeriodRequest,
): ValueRange {
  if (preset !== "last-hour") return { min, max };
  return { min: min / HOURS_PER_DAY, max: max / HOURS_PER_DAY };
}

export function dailyFigures(
  metric: DailyMetric,
  period: PeriodRequest,
): ChartCardPayload {
  const seed = periodSeed(period) + metric.seedOffset;
  const days = periodDays(period);
  const current = buildDailySeries(
    "Period",
    seed,
    pointRange(metric.range, period),
    days,
  );
  const comparisonSeries = period.compare
    ? [
        buildDailySeries(
          "Comparison",
          seed + COMPARISON_SEED_OFFSET,
          pointRange(metric.comparisonRange, period),
          days,
        ),
      ]
    : undefined;
  const currentTotal = totalOf(current);
  return {
    value: currentTotal,
    ...comparedTo(
      currentTotal,
      comparisonSeries ? totalOf(comparisonSeries[0]) : undefined,
    ),
    series: [current],
    comparisonSeries,
  };
}

function dailyKpi(metric: DailyMetric, period: PeriodRequest): KpiCardPayload {
  const figures = dailyFigures(metric, period);
  return {
    value: figures.value,
    delta: figures.delta,
    previousValue: figures.previousValue,
    sparkline: figures.series[0].data.map((point) => point.y),
  };
}

const LATENCY_PREVIOUS_SEED = 57;
const LATENCY_PREVIOUS_MIN_RATIO = 0.85;
const LATENCY_PREVIOUS_RATIO_RANGE = 0.3;

/** The average p95 of the latency charts, in milliseconds. */
function latencyKpi(period: PeriodRequest): KpiCardPayload {
  const sparkline = latencyPoints(period).map((point) => point.p95);
  const current = Math.round(
    sparkline.reduce((acc, value) => acc + value, 0) / sparkline.length,
  );
  const ratio =
    LATENCY_PREVIOUS_MIN_RATIO +
    deterministicRandom(LATENCY_PREVIOUS_SEED, hashKey(period.preset ?? "")) *
      LATENCY_PREVIOUS_RATIO_RANGE;
  const previous = period.compare ? Math.round(current * ratio) : undefined;
  return { value: current, ...comparedTo(current, previous), sparkline };
}

/** The KPI of a metric: latency, a daily metric, or revenue for an unknown one. */
export function kpiOf(metric: string, period: PeriodRequest): KpiCardPayload {
  if (metric === "latency") return latencyKpi(period);
  return dailyKpi(
    ownEntry(DAILY_METRICS, metric) ?? DAILY_METRICS.revenue,
    period,
  );
}
