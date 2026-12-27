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
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import { eventsFor } from "../query";
import { type CalendarRefusal } from "../save";
import { CalendarStore } from "../store";
import { dayOf, isDayKey, minutesOfDay, todayKey } from "../time";
import { seedTeam } from "./data";
import {
  CALENDAR_TEAM_API,
  CALENDAR_TEAM_TOPIC,
  PageCalendarTeam,
  TEAM_DAY_END,
  TEAM_DAY_START,
} from "./page";

const MINUTES_PER_HOUR = 60;
const CHANGED = "changed";

function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

const OPENS = minutesOf(TEAM_DAY_START);
const CLOSES = minutesOf(TEAM_DAY_END);

function endsAfterClosing(event: CalendarEvent): boolean {
  if (!event.end) return false;
  const nextDay = dayOf(event.end) !== dayOf(event.start);
  return nextDay || minutesOfDay(event.end) > CLOSES;
}

function final(message: string, field: string): CalendarRefusal {
  return { message, field, retryable: false };
}

/** Why a meeting may not be written: it has a title, and it takes place in office hours. */
export function refuseMeeting(
  event: CalendarEvent,
): CalendarRefusal | undefined {
  if (!event.title.trim()) return final("Give the meeting a title.", "title");
  if (event.allDay || isDayKey(event.start)) return undefined;
  if (event.end && Date.parse(event.end) <= Date.parse(event.start)) {
    return final("The meeting ends before it starts.", "end");
  }
  if (minutesOfDay(event.start) < OPENS) {
    return final(`Meetings start at ${TEAM_DAY_START} or later.`, "start");
  }
  if (endsAfterClosing(event)) {
    return final(`Meetings end by ${TEAM_DAY_END}.`, "end");
  }
  return undefined;
}

const store = new CalendarStore(seedTeam, {
  idPrefix: "team",
  refuse: refuseMeeting,
  complete: (event) => ({ ...event, categoryId: event.categoryId ?? "design" }),
  changeableFrom: todayKey,
});

/**
 * The routes of the "Team calendar" demo: the meetings of five categories,
 * searched on the server. The save writes each change, answers a conflict
 * on a meeting that changed meanwhile, refuses a meeting without a title or
 * outside office hours, splits an occurrence off the weekday standup, keeps
 * the standups before today when the whole series changes, and
 * publishes on the page's topic so other tabs read the meetings again.
 */
export class CalendarTeamController extends Controller(CALENDAR_TEAM_API) {
  @AuthUserWithPermission(PageCalendarTeam)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): CalendarData {
    const query = readCalendarQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  async save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageCalendarTeam.calendar.editAction) _user: User,
  ): Promise<CalendarSaveResponse> {
    const answer = store.save(readCalendarSaveRequest(body));
    if (answer.events?.length || answer.removed?.length) {
      await PublishMessage(CALENDAR_TEAM_TOPIC, CHANGED);
    }
    return answer;
  }

  @Post("reset")
  async reset(
    @AuthUserWithPermission(PageCalendarTeam.calendar.editAction) _user: User,
  ) {
    store.reset();
    await PublishMessage(CALENDAR_TEAM_TOPIC, CHANGED);
    return { reset: true };
  }
}
