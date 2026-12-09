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
  AgendaData,
  AgendaEvent,
} from "@antelopejs/interface-dms/base/full-agenda-types";
import type { AgendaSaveResponse } from "@antelopejs/interface-dms/base/full-agenda-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import { eventsFor } from "../query";
import {
  readAgendaQuery,
  readAgendaSaveRequest,
} from "@antelopejs/interface-dms/base/full-agenda";
import { type AgendaRefusal } from "../save";
import { AgendaStore } from "../store";
import { dayOf, isDayKey, minutesOfDay, todayKey } from "../time";
import { seedTeam } from "./data";
import {
  AGENDA_TEAM_API,
  AGENDA_TEAM_TOPIC,
  PageAgendaTeam,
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

function endsAfterClosing(event: AgendaEvent): boolean {
  if (!event.end) return false;
  const nextDay = dayOf(event.end) !== dayOf(event.start);
  return nextDay
    ? minutesOfDay(event.end) > 0
    : minutesOfDay(event.end) > CLOSES;
}

function final(message: string, field: string): AgendaRefusal {
  return { message, field, retryable: false };
}

function refuseMeeting(event: AgendaEvent): AgendaRefusal | undefined {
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

const store = new AgendaStore(seedTeam, {
  idPrefix: "team",
  refuse: refuseMeeting,
  complete: (event) => ({ ...event, calendarId: event.calendarId ?? "design" }),
  changeableFrom: todayKey,
});

/**
 * The routes of the "Team calendar" demo: the meetings of five calendars,
 * searched on the server. The save writes each change, answers a conflict
 * on a meeting that changed meanwhile, refuses a meeting without a title or
 * outside office hours, splits an occurrence off the weekday standup, keeps
 * the standups before today when the whole series changes, and
 * publishes on the page's topic so other tabs read the meetings again.
 */
export class AgendaTeamController extends Controller(AGENDA_TEAM_API) {
  @AuthUserWithPermission(PageAgendaTeam)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): AgendaData {
    const query = readAgendaQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  async save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageAgendaTeam.agenda.editAction) _user: User,
  ): Promise<AgendaSaveResponse> {
    const answer = store.save(readAgendaSaveRequest(body));
    if (answer.events?.length || answer.removed?.length) {
      await PublishMessage(AGENDA_TEAM_TOPIC, CHANGED);
    }
    return answer;
  }

  @Post("reset")
  async reset(
    @AuthUserWithPermission(PageAgendaTeam.agenda.editAction) _user: User,
  ) {
    store.reset();
    await PublishMessage(AGENDA_TEAM_TOPIC, CHANGED);
    return { reset: true };
  }
}
