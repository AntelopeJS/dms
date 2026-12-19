import type { CalendarOccurrence, CalendarPlacement } from "./calendarModel";
import type { CalendarDropTarget } from "./calendarDragModel";
import { MINUTE_MS, addDays, daysBetween, zonedEpoch } from "./calendarTime";
import {
  allDayPlacement,
  snapInstant,
  snapTo,
  timedFrom,
} from "./calendarDragBasics";
import type {
  CalendarCreateDrag,
  CalendarDragConfig,
  CalendarDragSource,
  CalendarOccurrenceDrag,
} from "./calendarDragBasics";

type TimeTarget = CalendarDropTarget & { minutes: number };

const isTimeTarget = (target: CalendarDropTarget): target is TimeTarget =>
  target.minutes !== undefined;

const durationMs = (occurrence: CalendarOccurrence) =>
  occurrence.end - occurrence.start;

function shiftDays(
  occurrence: CalendarOccurrence,
  days: number,
  config: CalendarDragConfig,
): CalendarPlacement {
  if (occurrence.allDay) {
    return allDayPlacement(
      addDays(occurrence.startDay, days),
      addDays(occurrence.endDay, days),
      config,
    );
  }
  const start = zonedEpoch(
    addDays(occurrence.startDay, days),
    occurrence.startMinutes,
    config.timeZone,
  );
  return { start, end: start + durationMs(occurrence), allDay: false };
}

function placeMoveAtTime(
  occurrence: CalendarOccurrence,
  origin: CalendarDropTarget,
  target: TimeTarget,
  config: CalendarDragConfig,
): CalendarPlacement {
  const { minutes } = target;
  if (occurrence.allDay || origin.minutes === undefined) {
    const start = zonedEpoch(
      target.day,
      snapTo(minutes, config.snapMinutes),
      config.timeZone,
    );
    const length = occurrence.allDay
      ? config.defaultDurationMinutes * MINUTE_MS
      : durationMs(occurrence);
    return { start, end: start + length, allDay: false };
  }
  if (origin.instant !== undefined && target.instant !== undefined) {
    const step = Math.max(config.snapMinutes, 1) * MINUTE_MS;
    const shift = Math.round((target.instant - origin.instant) / step) * step;
    return timedFrom(occurrence.start + shift, durationMs(occurrence));
  }
  const delta = snapTo(minutes - origin.minutes, config.snapMinutes);
  const days = daysBetween(origin.day, target.day);
  const start =
    delta === 0 && days === 0
      ? occurrence.start
      : zonedEpoch(
          addDays(occurrence.startDay, days),
          occurrence.startMinutes + delta,
          config.timeZone,
        );
  return { start, end: start + durationMs(occurrence), allDay: false };
}

function placeMove(
  source: CalendarOccurrenceDrag,
  target: CalendarDropTarget,
  config: CalendarDragConfig,
): CalendarPlacement {
  const { occurrence } = source;
  const origin: CalendarDropTarget = source.origin ?? {
    day: occurrence.startDay,
    minutes: occurrence.allDay ? undefined : occurrence.startMinutes,
  };
  const days = daysBetween(origin.day, target.day);
  if (target.asAllDay) {
    return origin.asAllDay || occurrence.allDay
      ? shiftDays(occurrence, days, config)
      : allDayPlacement(target.day, target.day, config);
  }
  if (occurrence.allDay && isTimeTarget(origin))
    return shiftDays(occurrence, days, config);
  if (isTimeTarget(target)) {
    return placeMoveAtTime(occurrence, origin, target, config);
  }
  return shiftDays(occurrence, days, config);
}

function clampLength(length: number, config: CalendarDragConfig): number {
  return Math.max(length, Math.max(config.minDurationMinutes, 1) * MINUTE_MS);
}

function edgeInstant(
  target: CalendarDropTarget,
  config: CalendarDragConfig,
): number | null {
  if (!isTimeTarget(target)) return null;
  if (target.instant !== undefined) {
    return snapInstant(target.instant, config.snapMinutes, config.timeZone);
  }
  return zonedEpoch(
    target.day,
    snapTo(target.minutes, config.snapMinutes),
    config.timeZone,
  );
}

function dayEdgeInstant(
  occurrence: CalendarOccurrence,
  target: CalendarDropTarget,
  isEnd: boolean,
  config: CalendarDragConfig,
): number {
  if (!isEnd) {
    return zonedEpoch(target.day, occurrence.startMinutes, config.timeZone);
  }
  return occurrence.endMinutes === 0 && occurrence.end > occurrence.start
    ? zonedEpoch(addDays(target.day, 1), 0, config.timeZone)
    : zonedEpoch(target.day, occurrence.endMinutes, config.timeZone);
}

function placeResize(
  source: CalendarOccurrenceDrag,
  target: CalendarDropTarget,
  config: CalendarDragConfig,
): CalendarPlacement {
  const { occurrence } = source;
  const isEnd = source.kind === "resizeEnd";
  if (occurrence.allDay) {
    return isEnd
      ? allDayPlacement(
          occurrence.startDay,
          target.day < occurrence.startDay ? occurrence.startDay : target.day,
          config,
        )
      : allDayPlacement(
          target.day > occurrence.endDay ? occurrence.endDay : target.day,
          occurrence.endDay,
          config,
        );
  }
  const edge =
    (isEnd ? target.unitEnd : undefined) ??
    edgeInstant(target, config) ??
    dayEdgeInstant(occurrence, target, isEnd, config);
  if (isEnd) {
    const end = occurrence.start + clampLength(edge - occurrence.start, config);
    return { start: occurrence.start, end, allDay: false };
  }
  const start = occurrence.end - clampLength(occurrence.end - edge, config);
  return { start, end: occurrence.end, allDay: false };
}

function ordered<T extends CalendarDropTarget>(a: T, b: T): [T, T] {
  const rank = (target: CalendarDropTarget) => target.minutes ?? 0;
  if (a.day !== b.day) return a.day < b.day ? [a, b] : [b, a];
  return rank(a) <= rank(b) ? [a, b] : [b, a];
}

function placeRange(
  source: CalendarCreateDrag,
  target: CalendarDropTarget,
  config: CalendarDragConfig,
): CalendarPlacement {
  const origin = source.origin ?? target;
  if (isTimeTarget(origin) && isTimeTarget(target)) {
    const [low, high] = ordered(origin, target);
    const snap = Math.max(config.snapMinutes, 1);
    const start =
      low.unitEnd !== undefined && low.instant !== undefined
        ? low.instant
        : zonedEpoch(
            low.day,
            Math.floor(low.minutes / snap) * snap,
            config.timeZone,
          );
    const end =
      high.unitEnd ??
      zonedEpoch(
        high.day,
        Math.floor(high.minutes / snap) * snap + snap,
        config.timeZone,
      );
    return timedFrom(start, clampLength(end - start, config));
  }
  const [first, last] = ordered(origin, target);
  return allDayPlacement(first.day, last.day, config);
}

/** The placement a drag gives over `target`. */
export function placeDrag(
  source: CalendarDragSource,
  target: CalendarDropTarget,
  config: CalendarDragConfig,
): CalendarPlacement {
  if (source.kind === "create") return placeRange(source, target, config);
  if (source.kind === "move") return placeMove(source, target, config);
  return placeResize(source, target, config);
}
