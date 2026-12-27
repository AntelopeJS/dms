import type { PeriodRequest } from "@antelopejs/interface-dms/period-request";
import { addDays, dayOf, daysBetween } from "../../calendar/time";
import {
  deterministicRandom,
  type NamedSeries,
  resolveSeed,
} from "./dashboard-data";

const ONE_DAY_MS = 86400000;
const DEFAULT_PERIOD_DAYS = 30;
const MAX_PERIOD_DAYS = 366;
/** The zone of a request that names none. */
export const FALLBACK_TIME_ZONE = "UTC";

function daysFrom(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(start, index));
}

/**
 * The calendar days of the selected period in the reader's time zone, up to
 * today: a period still running ("this month") stops at today, no period means
 * the last 30 days, and a window of 24 hours at most ("last 24 hours") counts
 * as the day it ends on.
 */
export function periodDays({
  range,
  timeZone = FALLBACK_TIME_ZONE,
}: PeriodRequest): string[] {
  const dayAt = (instant: Date) => dayOf(instant.toISOString(), timeZone);
  const today = dayAt(new Date());
  if (!range) {
    return daysFrom(
      addDays(today, 1 - DEFAULT_PERIOD_DAYS),
      DEFAULT_PERIOD_DAYS,
    );
  }
  const lastDay = dayAt(range.to);
  const end = lastDay < today ? lastDay : today;
  const isOneDay = range.to.getTime() - range.from.getTime() <= ONE_DAY_MS;
  const start = isOneDay ? end : dayAt(range.from);
  const length = daysBetween(start, end) + 1;
  return daysFrom(start, Math.min(Math.max(length, 1), MAX_PERIOD_DAYS));
}

/** The seed of a period's figures: one per preset and first day, so they hold still while a rolling window moves. */
export function periodSeed(period: PeriodRequest): number {
  return resolveSeed(
    period.preset,
    period.range ? periodDays(period)[0] : undefined,
  );
}

export interface ValueRange {
  min: number;
  max: number;
}

export function buildDailySeries(
  name: string,
  seed: number,
  range: ValueRange,
  days: string[],
): NamedSeries {
  const data = days.map((x, index) => ({
    x,
    y: Math.round(
      range.min + deterministicRandom(seed, index) * (range.max - range.min),
    ),
  }));
  return { name, data };
}
