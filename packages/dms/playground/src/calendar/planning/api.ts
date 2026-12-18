import {
  Context,
  Controller,
  Get,
  JSONBody,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { CalendarData } from "@antelopejs/interface-dms/base/calendar-types";
import type { CalendarSaveResponse } from "@antelopejs/interface-dms/base/calendar-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventsFor } from "../query";
import {
  readCalendarQuery,
  readCalendarSaveRequest,
} from "@antelopejs/interface-dms/base/calendar";
import { CalendarStore } from "../store";
import { CALENDAR_PLANNING_API, PageCalendarPlanning } from "./page";
import { completeTask, refuseTask, seedPlanning } from "./tasks";

const store = new CalendarStore(seedPlanning, {
  idPrefix: "planning",
  refuse: refuseTask,
  complete: completeTask,
});

/**
 * The routes of the "Resource schedule" demo: tasks planned on people by
 * slot. The save writes a move across people or slots, and refuses a task
 * dropped on a person who already holds one in that slot.
 */
export class CalendarPlanningController extends Controller(
  CALENDAR_PLANNING_API,
) {
  @AuthUserWithPermission(PageCalendarPlanning)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): CalendarData {
    const query = readCalendarQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageCalendarPlanning.calendar.editAction)
    _user: User,
  ): CalendarSaveResponse {
    return store.save(readCalendarSaveRequest(body));
  }

  @Post("reset")
  reset(
    @AuthUserWithPermission(PageCalendarPlanning.calendar.editAction)
    _user: User,
  ) {
    store.reset();
    return { reset: true };
  }
}
