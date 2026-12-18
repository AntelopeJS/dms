import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { GetMetadata } from "@antelopejs/interface-core";
import { permissionGuards } from "@antelopejs/interface-dms/internal/permission-guards";
import { PageMetadata } from "@antelopejs/interface-dms/page";
import { CalendarBookingsController } from "./bookings/api";
import { PageCalendarBookings } from "./bookings/page";
import { CalendarBoxedController } from "./boxed/api";
import { PageCalendarBoxed } from "./boxed/page";
import { CalendarEmbeddedController } from "./embedded/api";
import { bookingsCalendar, PageCalendarEmbedded } from "./embedded/page";
import { CalendarLeaveController } from "./leave/api";
import { PageCalendarLeave } from "./leave/page";
import { CalendarPlanningController } from "./planning/api";
import { PageCalendarPlanning } from "./planning/page";
import { CalendarRosterController } from "./roster/api";
import { PageCalendarRoster } from "./roster/page";
import { CalendarTeamController } from "./team/api";
import { PageCalendarTeam } from "./team/page";

const DEMOS = [
  {
    controller: CalendarBookingsController,
    page: PageCalendarBookings,
    edit: PageCalendarBookings.calendar.editAction,
  },
  {
    controller: CalendarBoxedController,
    page: PageCalendarBoxed,
    edit: PageCalendarBoxed.calendar.editAction,
  },
  {
    controller: CalendarEmbeddedController,
    page: PageCalendarEmbedded,
    edit: bookingsCalendar.editAction,
  },
  {
    controller: CalendarLeaveController,
    page: PageCalendarLeave,
    edit: PageCalendarLeave.calendar.editAction,
  },
  {
    controller: CalendarPlanningController,
    page: PageCalendarPlanning,
    edit: PageCalendarPlanning.calendar.editAction,
  },
  {
    controller: CalendarRosterController,
    page: PageCalendarRoster,
    edit: PageCalendarRoster.calendar.editAction,
  },
  {
    controller: CalendarTeamController,
    page: PageCalendarTeam,
    edit: PageCalendarTeam.calendar.editAction,
  },
];

const LayoutOptions = z.object({
  headerActions: z.array(
    z.object({
      permission: z.string().optional(),
      target: z.object({ url: z.string().optional() }),
    }),
  ),
});

/** The `permission` of the one header button posting to a reset route. */
function resetPermission(
  page: (typeof DEMOS)[number]["page"],
): string | undefined {
  const { headerActions } = LayoutOptions.parse(
    GetMetadata(page, PageMetadata).layout?.options,
  );
  const reset = headerActions.filter((button) =>
    button.target.url?.endsWith("/reset"),
  );
  assert.equal(reset.length, 1);
  return reset[0]?.permission;
}

/** Resolves when every case has run. */
export const settled = Promise.all(
  DEMOS.map(({ controller, page, edit }) =>
    test(`${controller.name} reset: the route and its header button both need the calendar's edit action; fails when a role holding only the page can reset the demo`, () => {
      const guard = permissionGuards
        .values()
        .find((entry) => entry.site === `${controller.name}.reset`);
      assert.equal(guard?.target, edit);
      assert.equal(resetPermission(page), "calendar.edit");
    }),
  ),
);
