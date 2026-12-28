import {
  Context,
  Controller,
  Get,
  JSONBody,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type {
  CalendarData,
  CalendarEvent,
  CalendarSaveResponse,
} from "@antelopejs/interface-dms/base/calendar";
import {
  readCalendarQuery,
  readCalendarSaveRequest,
} from "@antelopejs/interface-dms/base/calendar-route";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventInRange, eventsFor } from "../query";
import { type CalendarRefusal, actionId, missing } from "../save";
import { CalendarStore } from "../store";
import {
  addDays,
  dayOf,
  endsBeforeStart,
  isDayKey,
  timeOf,
  weekdayOf,
  zonedInstant,
} from "../time";
import { BOXED_LOCATIONS, markedDone, seedBoxed } from "./data";
import { CALENDAR_BOXED_API, PageCalendarBoxed } from "./page";

const DAYS_PER_WEEK = 7;
const SUNDAY = 0;
const PLACES = new Set(BOXED_LOCATIONS.map((option) => option.value));
const GONE = "This meeting no longer exists.";

/** Why a meeting may not be written: it has a subject, ends after it starts, on a day the branch opens, in a place it knows. */
export function refuseSalesMeeting(
  event: CalendarEvent,
): CalendarRefusal | undefined {
  if (!event.title.trim()) {
    return { message: "Give the meeting a subject.", field: "title" };
  }
  if (endsBeforeStart(event)) {
    return { message: "The meeting ends before it starts.", field: "end" };
  }
  if (weekdayOf(dayOf(event.start)) === SUNDAY) {
    return { message: "The branch is closed on Sundays.", field: "start" };
  }
  if (event.location && !PLACES.has(event.location)) {
    return {
      message: `Unknown place: ${event.location}. Pick Liège, Namur, Brussels or Video call.`,
      field: "location",
    };
  }
  return undefined;
}

const store = new CalendarStore(seedBoxed, {
  idPrefix: "boxed",
  refuse: refuseSalesMeeting,
  complete: (event) => ({
    ...event,
    categoryId: event.categoryId ?? "meeting",
    data: { client: "", done: false, ...event.data },
  }),
});

function nextWeek(event: CalendarEvent, id: string): CalendarEvent {
  const shift = (value: string) =>
    isDayKey(value)
      ? addDays(value, DAYS_PER_WEEK)
      : zonedInstant(addDays(dayOf(value), DAYS_PER_WEEK), timeOf(value));
  return {
    ...event,
    id,
    start: shift(event.start),
    end: event.end && shift(event.end),
    muted: undefined,
    badges: undefined,
    data: { ...event.data, done: false },
  };
}

/**
 * The routes of the "Sales calendar" demo: meetings filtered on the server by
 * place and category, written by the save (no meeting on a Sunday, a place
 * the branch knows), marked as done or copied a week later by the event
 * actions, summed up by the toolbar's action.
 */
export class CalendarBoxedController extends Controller(CALENDAR_BOXED_API) {
  @AuthUserWithPermission(PageCalendarBoxed)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): CalendarData {
    const query = readCalendarQuery(ctx.url.searchParams);
    return {
      events: store.answer(eventsFor(store.events, query)),
    };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageCalendarBoxed.calendar.editAction) _user: User,
  ): CalendarSaveResponse {
    return store.save(readCalendarSaveRequest(body));
  }

  @Post("done")
  done(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(PageCalendarBoxed.calendar.editAction) _user: User,
  ) {
    const event = store.find(actionId(ctx.url.searchParams));
    if (!event) throw missing(GONE);
    store.put(markedDone(event));
    return { message: `${event.title} is marked as done` };
  }

  @Post("duplicate")
  duplicate(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(PageCalendarBoxed.calendar.editAction) _user: User,
  ) {
    const event = store.find(actionId(ctx.url.searchParams));
    if (!event) throw missing(GONE);
    const copy = store.put(nextWeek(event, store.nextId()));
    return { message: `${event.title} is copied to ${dayOf(copy.start)}` };
  }

  @Post("recap")
  recap(@Context() ctx: RequestContext) {
    const params = ctx.url.searchParams;
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    const shown = store.events.filter((event) =>
      eventInRange(event, { from, to }),
    );
    return {
      message: `A summary of ${shown.length} meetings is sent to the team`,
    };
  }

  @Post("reset")
  reset(
    @AuthUserWithPermission(PageCalendarBoxed.calendar.editAction) _user: User,
  ) {
    store.reset();
    return { reset: true };
  }
}
