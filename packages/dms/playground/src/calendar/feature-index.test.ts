import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import type { CalendarBuilder } from "@antelopejs/interface-dms/base/calendar";
import { CALENDAR_FEATURES } from "../feature-index/calendar";
import { PageCalendarBookings } from "./bookings/page";
import { PageCalendarBoxed } from "./boxed/page";
import {
  bookingsCalendar,
  bookingsDrawer,
  PageCalendarEmbedded,
  roomScheduleModal,
} from "./embedded/page";
import { PageCalendarLeave } from "./leave/page";
import { PageCalendarPlanning } from "./planning/page";
import { PageCalendarRoster } from "./roster/page";
import { PageCalendarTeam } from "./team/page";

/** The Calendar blocks each demo page declares, by the path the feature index gives it. */
const CALENDARS_OF = new Map([
  ["/calendar/calendar-team", [PageCalendarTeam.calendar]],
  ["/calendar/calendar-boxed", [PageCalendarBoxed.calendar]],
  [
    "/calendar/calendar-embedded",
    [
      bookingsCalendar,
      roomScheduleModal,
      bookingsDrawer,
      PageCalendarEmbedded.onCall,
    ],
  ],
  ["/calendar/calendar-planning", [PageCalendarPlanning.calendar]],
  ["/calendar/calendar-roster", [PageCalendarRoster.calendar]],
  ["/calendar/calendar-leave", [PageCalendarLeave.calendar]],
  ["/calendar/calendar-bookings", [PageCalendarBookings.calendar]],
]);

const JsonObject = z.record(z.string(), z.json());

/** Every dotted path of a block's options, with the JSON of what it holds. */
function pathsOf(
  options: Record<string, z.infer<typeof z.json>>,
  prefix = "",
  into = new Map<string, string>(),
): Map<string, string> {
  for (const [key, value] of Object.entries(options)) {
    into.set(`${prefix}${key}`, JSON.stringify(value));
    const nested = JsonObject.safeParse(value);
    if (nested.success) pathsOf(nested.data, `${prefix}${key}.`, into);
  }
  return into;
}

function optionPaths(calendar: CalendarBuilder): Map<string, string> {
  const json = JsonObject.safeParse(
    JSON.parse(JSON.stringify(calendar.serializeSync().options ?? {})),
  );
  assert.ok(json.success, "the options of a Calendar are JSON");
  return pathsOf(json.data);
}

/** Whether the block sets what a claimed path says: set, `path=<json>`, or `!path` unset. */
function backs(paths: Map<string, string>, claim: string): boolean {
  if (claim.startsWith("!")) return !paths.has(claim.slice(1));
  const equals = claim.indexOf("=");
  if (equals === -1) return paths.has(claim);
  return paths.get(claim.slice(0, equals)) === claim.slice(equals + 1);
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("every Calendar feature points at a page this test reads; fails when a feature names a page with no listed block", () => {
    for (const { demo } of CALENDAR_FEATURES) {
      assert.ok(CALENDARS_OF.has(demo), `no Calendar listed for ${demo}`);
    }
  }),
  ...CALENDAR_FEATURES.map(({ feature, demo, options }) =>
    test(`the page of "${feature}" sets the options it claims; fails when the index claims an option the page does not pass`, () => {
      const calendars = CALENDARS_OF.get(demo) ?? [];
      const claims = options ?? [];
      assert.ok(
        calendars.some((calendar) => {
          const paths = optionPaths(calendar);
          return claims.every((claim) => backs(paths, claim));
        }),
        `${demo} has no Calendar setting ${claims.join(", ")}`,
      );
    }),
  ),
]);
