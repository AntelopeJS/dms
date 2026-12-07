import type { AgendaOccurrence, AgendaPlacement } from "./agendaModel";
import type { AgendaDropTarget } from "./agendaDragModel";
import { MINUTE_MS, addDays, daysBetween, zonedEpoch } from "./agendaTime";
import {
  allDayPlacement,
  snapInstant,
  snapTo,
  timedFrom,
} from "./agendaDragBasics";
import type {
  AgendaCreateDrag,
  AgendaDragConfig,
  AgendaDragSource,
  AgendaOccurrenceDrag,
} from "./agendaDragBasics";

/** A target over a time of day, not a day alone. */
type TimeTarget = AgendaDropTarget & { minutes: number };

const isTimeTarget = (target: AgendaDropTarget): target is TimeTarget =>
  target.minutes !== undefined;

const durationMs = (occurrence: AgendaOccurrence) =>
  occurrence.end - occurrence.start;

/** The occurrence moved by whole days, keeping its kind and time of day. */
function shiftDays(
  occurrence: AgendaOccurrence,
  days: number,
  config: AgendaDragConfig,
): AgendaPlacement {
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
  occurrence: AgendaOccurrence,
  origin: AgendaDropTarget,
  target: TimeTarget,
  config: AgendaDragConfig,
): AgendaPlacement {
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
  source: AgendaOccurrenceDrag,
  target: AgendaDropTarget,
  config: AgendaDragConfig,
): AgendaPlacement {
  const { occurrence } = source;
  const origin: AgendaDropTarget = source.origin ?? {
    day: occurrence.startDay,
    minutes: occurrence.allDay ? undefined : occurrence.startMinutes,
  };
  const days = daysBetween(origin.day, target.day);
  if (target.asAllDay) {
    return origin.asAllDay || occurrence.allDay
      ? shiftDays(occurrence, days, config)
      : allDayPlacement(target.day, target.day, config);
  }
  if (isTimeTarget(target)) {
    return placeMoveAtTime(occurrence, origin, target, config);
  }
  return shiftDays(occurrence, days, config);
}

/** Keeps a timed length at or above the shortest allowed. */
function clampLength(length: number, config: AgendaDragConfig): number {
  return Math.max(length, Math.max(config.minDurationMinutes, 1) * MINUTE_MS);
}

/** The instant a resize edge is dragged to, or `null` over a day alone. */
function edgeInstant(
  target: AgendaDropTarget,
  config: AgendaDragConfig,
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

/** Over a day alone an edge keeps its time of day; an end at midnight closes the day hovered. */
function dayEdgeInstant(
  occurrence: AgendaOccurrence,
  target: AgendaDropTarget,
  isEnd: boolean,
  config: AgendaDragConfig,
): number {
  if (!isEnd) {
    return zonedEpoch(target.day, occurrence.startMinutes, config.timeZone);
  }
  return occurrence.endMinutes === 0 && occurrence.end > occurrence.start
    ? zonedEpoch(addDays(target.day, 1), 0, config.timeZone)
    : zonedEpoch(target.day, occurrence.endMinutes, config.timeZone);
}

function placeResize(
  source: AgendaOccurrenceDrag,
  target: AgendaDropTarget,
  config: AgendaDragConfig,
): AgendaPlacement {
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
    edgeInstant(target, config) ??
    dayEdgeInstant(occurrence, target, isEnd, config);
  if (isEnd) {
    const end = occurrence.start + clampLength(edge - occurrence.start, config);
    return { start: occurrence.start, end, allDay: false };
  }
  const start = occurrence.end - clampLength(occurrence.end - edge, config);
  return { start, end: occurrence.end, allDay: false };
}

/** Orders two targets in time (day, then minutes). */
function ordered<T extends AgendaDropTarget>(a: T, b: T): [T, T] {
  const rank = (target: AgendaDropTarget) => target.minutes ?? 0;
  if (a.day !== b.day) return a.day < b.day ? [a, b] : [b, a];
  return rank(a) <= rank(b) ? [a, b] : [b, a];
}

function placeRange(
  source: AgendaCreateDrag,
  target: AgendaDropTarget,
  config: AgendaDragConfig,
): AgendaPlacement {
  const origin = source.origin ?? target;
  if (isTimeTarget(origin) && isTimeTarget(target)) {
    const [low, high] = ordered(origin, target);
    const snap = Math.max(config.snapMinutes, 1);
    const start = zonedEpoch(
      low.day,
      Math.floor(low.minutes / snap) * snap,
      config.timeZone,
    );
    const end = zonedEpoch(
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
  source: AgendaDragSource,
  target: AgendaDropTarget,
  config: AgendaDragConfig,
): AgendaPlacement {
  if (source.kind === "create") return placeRange(source, target, config);
  if (source.kind === "move") return placeMove(source, target, config);
  return placeResize(source, target, config);
}
