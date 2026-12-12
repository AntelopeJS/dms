import type { NamedValue } from "vue-i18n";

import type { Ref } from "vue";
import type {
  AgendaContext,
  AgendaOccurrence,
  AgendaFormat,
  AgendaPlacement,
  ResolvedAgendaOptions,
} from "./agendaModel";
import type { AgendaDragPreview } from "./agendaDragModel";
import type {
  AgendaDragSource,
  AgendaOccurrenceDrag,
} from "./agendaDragBasics";
import {
  lastDayOf,
  occurrencePlacement,
  samePlacement,
} from "./agendaDragBasics";
import { detach } from "../detach";
import { zonedDayKey } from "./agendaTime";
import { placementChange, type AgendaResourceMove } from "./agendaDragChange";

/** What a drop needs of the agenda (a part of `AgendaDragDeps`). */
export interface AgendaDropCommitDeps {
  options: Readonly<Ref<ResolvedAgendaOptions>>;
  apply: AgendaContext["apply"];
  createAt: AgendaContext["createAt"];
  format: AgendaFormat;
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
  source: AgendaOccurrenceDrag,
  dropResourceId: string | undefined,
): AgendaResourceMove | undefined {
  const from = source.resourceId;
  if (source.kind !== "move" || from === undefined) return undefined;
  if (dropResourceId === undefined || dropResourceId === from) return undefined;
  return { from, to: dropResourceId };
}

export class AgendaDropCommitter {
  constructor(
    private readonly deps: AgendaDropCommitDeps,
    private readonly announce: Announce,
    private readonly refocus: Refocus = NO_REFOCUS,
  ) {}

  /** Writes `dms.agenda.drag.<key>` to the live region. */
  say(key: string, params: NamedValue = {}): void {
    this.announce(this.deps.t(`dms.agenda.drag.${key}`, params));
  }

  /** "Monday 26 October 09:00 – 10:00", or the days of an all-day placement. */
  describe(placement: AgendaPlacement): string {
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
    source: AgendaDragSource,
    title: string,
    dropped: AgendaDragPreview | null,
    keepsFocus = false,
  ): void {
    if (!dropped) {
      this.say("cancelled");
      return;
    }
    const placement: AgendaPlacement = {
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
    change: Parameters<AgendaDropCommitDeps["apply"]>[0],
    occurrence: AgendaOccurrence,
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
    source: AgendaOccurrenceDrag,
    title: string,
    placement: AgendaPlacement,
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
