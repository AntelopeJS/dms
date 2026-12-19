import type { CalendarEvent } from "@antelopejs/interface-dms/base/calendar-types";
import type { RuleContext } from "../store";
import type { CalendarRefusal } from "../save";
import { currentWeek, dayOf, timeOf } from "../time";
import { personName, PLANNING_SLOTS } from "./data";
import { slotSpan, workingDayFrom } from "./slots";

/**
 * A task: id, client, category, person, working days after Monday, the slot
 * it starts in (1 for S1), how many slots it takes, dossier, remark.
 */
type TaskSeed = [
  id: string,
  client: string,
  categoryId: string,
  resourceId: string,
  day: number,
  slot: number,
  slots: number,
  dossier: string,
  remark: string,
];

const TASK_SEEDS: TaskSeed[] = [
  [
    "pl-1",
    "Lemaire",
    "drawing",
    "verschuren",
    0,
    3,
    4,
    "D-4471",
    "Two floors, runs on into Tuesday morning.",
  ],
  ["pl-2", "Peters", "drawing", "carre", 0, 1, 2, "D-4472", ""],
  [
    "pl-3",
    "Musin",
    "review",
    "torrekens",
    4,
    1,
    1,
    "D-4468",
    "Final check before the filing.",
  ],
  ["pl-4", "Colin", "estimate", "roberts", 0, 2, 2, "D-4469", ""],
  [
    "pl-5",
    "Peters",
    "estimate",
    "villers",
    1,
    1,
    1,
    "D-4472",
    "Waits for the drawings.",
  ],
  ["pl-6", "Dupont", "filing", "stone", 1, 3, 2, "D-4465", ""],
  [
    "pl-7",
    "Jacob",
    "filing",
    "laurent",
    2,
    1,
    2,
    "D-4470",
    "Municipal form, two copies.",
  ],
  ["pl-8", "Remacle", "drawing", "gobbe", 2, 2, 3, "D-4473", ""],
  ["pl-9", "Fraipont", "review", "torrekens", 1, 2, 1, "D-4466", ""],
  ["pl-10", "Hardy", "drawing", "carre", 3, 3, 2, "D-4474", ""],
  ["pl-11", "Willems", "estimate", "roberts", 3, 1, 2, "D-4475", ""],
  ["pl-12", "Moreau", "drawing", "verschuren", 6, 1, 3, "D-4476", "Next week."],
  ["pl-13", "Henrotte", "filing", "stone", 7, 2, 2, "D-4477", "Next week."],
  ["pl-14", "Gillet", "review", "torrekens", 8, 3, 1, "D-4478", "Next week."],
];

function taskFromSeed(monday: string, seed: TaskSeed): CalendarEvent {
  const [id, client, categoryId, resource, day, slot, slots] = seed;
  const [, , , , , , , dossier, remark] = seed;
  return {
    id,
    title: client,
    categoryId,
    resourceIds: [resource],
    ...slotSpan(workingDayFrom(monday, day), slot - 1, slots),
    data: { dossier, remark },
  };
}

/** The tasks of the current week and the next. */
export function seedPlanning(): CalendarEvent[] {
  const monday = currentWeek();
  return TASK_SEEDS.map((seed) => taskFromSeed(monday, seed));
}

/** A task the route has no dossier or client for gets a placeholder. */
export function completeTask(event: CalendarEvent): CalendarEvent {
  return {
    ...event,
    title: event.title || "New task",
    categoryId: event.categoryId ?? "drawing",
    data: { dossier: "", remark: "", ...event.data },
  };
}

function overlaps(event: CalendarEvent, other: CalendarEvent): boolean {
  const end = Date.parse(event.end ?? event.start);
  const otherEnd = Date.parse(other.end ?? other.start);
  return Date.parse(event.start) < otherEnd && Date.parse(other.start) < end;
}

/** "Tuesday S2": the day and slot an instant falls in. */
function slotLabel(instant: string): string {
  const weekday = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(`${dayOf(instant)}T12:00:00Z`));
  const time = timeOf(instant);
  const slot = PLANNING_SLOTS.find(
    (candidate) => candidate.start <= time && time < candidate.end,
  );
  return slot ? `${weekday} ${slot.id}` : `${weekday} ${time}`;
}

/**
 * Why a task may not be written: it has a client, it is planned on a known
 * person, and no one holds two tasks in the same slot.
 */
export function refuseTask(
  event: CalendarEvent,
  { events }: RuleContext,
): CalendarRefusal | undefined {
  if (!event.title.trim()) {
    return { message: "Give the task a client.", field: "title" };
  }
  const people = event.resourceIds ?? [];
  const unknown = people.find((id) => personName(id) === undefined);
  if (unknown) {
    return {
      message: `${unknown} is not in the office.`,
      field: "resourceIds",
    };
  }
  for (const person of people) {
    const clash = events.find(
      (other) =>
        other.id !== event.id &&
        other.resourceIds?.includes(person) &&
        overlaps(event, other),
    );
    if (clash) {
      return {
        message: `${personName(person)} already has ${clash.title} on ${slotLabel(clash.start)}.`,
        field: "resourceIds",
        retryable: false,
      };
    }
  }
  return undefined;
}
