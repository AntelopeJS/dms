import type { PeriodRequest } from "@antelopejs/interface-dms/period-request";
import { minutesOfDay } from "../../calendar/time";
import { deterministicRandom } from "./dashboard-data";
import {
  FALLBACK_TIME_ZONE,
  periodDays,
  periodSeed,
} from "./dashboard-periods";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1_440;
const FINE_STEP_MINUTES = 5;
const TIME_PART_LENGTH = 2;
/** What `MM-DD` leaves out of an ISO day. */
const YEAR_PREFIX_LENGTH = "2026-".length;
const LATENCY_SEED = 31;
const LATENCY_P50_MIN = 16;
const LATENCY_P50_RANGE = 12;
const LATENCY_P95_MULTIPLIER = 2.4;
const LATENCY_P99_MULTIPLIER = 1.7;

function timeLabel(minutes: number): string {
  return [Math.floor(minutes / MINUTES_PER_HOUR), minutes % MINUTES_PER_HOUR]
    .map((part) => String(part).padStart(TIME_PART_LENGTH, "0"))
    .join(":");
}

/**
 * The points of the ops charts over the period, in the reader's time zone: one
 * per day (`MM-DD`, as wide as an hour on the axis), per hour within a day, or
 * per five minutes within an hour, up to now. Without a period, the last 24
 * hours.
 */
export function opsLabels(period: PeriodRequest): string[] {
  const { range, timeZone = FALLBACK_TIME_ZONE } = period;
  const days = periodDays(period);
  if (range && days.length > 1) {
    return days.map((day) => day.slice(YEAR_PREFIX_LENGTH));
  }
  const now = Date.now();
  const end = Math.min(range?.to.getTime() ?? now, now);
  const minutes = range
    ? (end - range.from.getTime()) / MS_PER_MINUTE
    : MINUTES_PER_DAY;
  const step =
    minutes > MINUTES_PER_HOUR ? MINUTES_PER_HOUR : FINE_STEP_MINUTES;
  const count = Math.max(Math.ceil(minutes / step), 1);
  return Array.from({ length: count }, (_, index) => {
    const instant = end - (count - 1 - index) * step * MS_PER_MINUTE;
    const minute = minutesOfDay(new Date(instant).toISOString(), timeZone);
    return timeLabel(minute - (minute % step));
  });
}

interface LatencyPercentiles {
  p50: number;
  p95: number;
  p99: number;
}

interface LatencyPoint extends LatencyPercentiles {
  label: string;
}

function latencyPercentiles(seed: number, index: number): LatencyPercentiles {
  const p50 =
    LATENCY_P50_MIN + deterministicRandom(seed, index) * LATENCY_P50_RANGE;
  const p95 =
    p50 * (LATENCY_P95_MULTIPLIER + deterministicRandom(seed + 1, index));
  const p99 =
    p95 * (LATENCY_P99_MULTIPLIER + deterministicRandom(seed + 2, index));
  return {
    p50: Math.round(p50),
    p95: Math.round(p95),
    p99: Math.round(p99),
  };
}

export function latencyPoints(period: PeriodRequest): LatencyPoint[] {
  const seed = LATENCY_SEED + periodSeed(period);
  return opsLabels(period).map((label, index) => ({
    label,
    ...latencyPercentiles(seed, index),
  }));
}
