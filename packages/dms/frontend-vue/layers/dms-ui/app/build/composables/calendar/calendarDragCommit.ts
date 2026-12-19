import type { NamedValue } from "vue-i18n";

import type { Ref } from "vue";
import type {
  CalendarContext,
  CalendarOccurrence,
  CalendarFormat,
  CalendarPlacement,
  ResolvedCalendarOptions,
} from "./calendarModel";
import type { CalendarDragPreview } from "./calendarDragModel";
import type {
  CalendarDragSource,
  CalendarOccurrenceDrag,
} from "./calendarDragBasics";
import {
  lastDayOf,
  occurrencePlacement,
  samePlacement,
} from "./calendarDragBasics";
import { detach } from "../detach";
import { zonedDayKey } from "./calendarTime";
import {
  placementChange,
  type CalendarResourceMove,
} from "./calendarDragChange";

/** What a drop needs of the calendar (a part of `CalendarDragDeps`). */
export interface CalendarDropCommitDeps {
  options: Readonly<Ref<ResolvedCalendarOptions>>;
  apply: CalendarContext["apply"];
  createAt: CalendarContext["createAt"];
  format: CalendarFormat;
  t: (key: string, params?: NamedValue) => string;
}

type Announce = (message: string) => void;

interface Refocus {
  now: (key: string) => void;
  settled: (key: string) => void;
}

const NO_REFOCUS: Refocus = { now: () => {}, settled: () => {} };

/** The resource a move leaves and the one it drops on, when they are two. */
function resourceMoveOf(
  source: CalendarOccurrenceDrag,
  dropResourceId: string | undefined,
): CalendarResourceMove | undefined {
  const from = source.resourceId;
  if (source.kind !== "move" || from === undefined) return undefined;
  if (dropResourceId === undefined || dropResourceId === from) return undefined;
  return { from, to: dropResourceId };
}

export class CalendarDropCommitter {
  constructor(
    private readonly deps: CalendarDropCommitDeps,
    private readonly announce: Announce,
    private readonly refocus: Refocus = NO_REFOCUS,
  ) {}

  /** Writes `dms.calendar.drag.<key>` to the live region. */
  say(key: string, params: NamedValue = {}): void {
    this.announce(this.deps.t(`dms.calendar.drag.${key}`, params));
  }

  /** "Monday 26 October 09:00 – 10:00", or the days of an all-day placement. */
  describe(placement: CalendarPlacement): string {
    const { format } = this.deps;
    const timeZone = this.deps.options.value.timeZone;
    const first = zonedDayKey(placement.start, timeZone);
    if (!placement.allDay) {
      return `${format.day(first, "long")} ${format.timeRange(placement.start, placement.end)}`;
    }
    const last = lastDayOf(placement, timeZone);
    return last === first
      ? format.day(first, "long")
      : `${format.day(first, "long")} – ${format.day(last, "long")}`;
  }

  /**
   * Commits what a drag left in `dropped` (`null`: dropped outside every
   * surface). `keepsFocus`: the moved chip had the focus (a key, or a drag
   * that began on a focused chip).
   */
  drop(
    source: CalendarDragSource,
    title: string,
    dropped: CalendarDragPreview | null,
    keepsFocus = false,
  ): void {
    if (!dropped) {
      this.say("cancelled");
      return;
    }
    const placement: CalendarPlacement = {
      start: dropped.start,
      end: dropped.end,
      allDay: dropped.allDay,
    };
    if (source.kind === "create") {
      this.deps.createAt(placement, dropped.resourceId);
      this.say("picked", { when: this.describe(placement) });
      return;
    }
    this.dropOccurrence(
      source,
      title,
      placement,
      dropped.resourceId,
      keepsFocus,
    );
  }

  private write(
    change: Parameters<CalendarDropCommitDeps["apply"]>[0],
    occurrence: CalendarOccurrence,
    refocusKey: string | undefined,
  ): void {
    const written = this.deps.apply(change, occurrence);
    if (refocusKey) this.refocus.now(refocusKey);
    detach(
      written.finally(() => {
        if (refocusKey) this.refocus.settled(refocusKey);
      }),
    );
  }

  private dropOccurrence(
    source: CalendarOccurrenceDrag,
    title: string,
    placement: CalendarPlacement,
    resourceId: string | undefined,
    keepsFocus: boolean,
  ): void {
    const { occurrence } = source;
    const timeZone = this.deps.options.value.timeZone;
    const refocusKey = keepsFocus ? occurrence.key : undefined;
    const resourceMove = resourceMoveOf(source, resourceId);
    if (
      !resourceMove &&
      samePlacement(placement, occurrencePlacement(occurrence))
    )
      return;
    const kind = source.kind === "move" ? "move" : "resize";
    this.write(
      placementChange(occurrence, placement, kind, timeZone, resourceMove),
      occurrence,
      refocusKey,
    );
    this.say(kind === "move" ? "moved" : "resized", {
      title,
      when: this.describe(placement),
    });
  }
}
