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
import { eventsFor } from "../query";
import {
  readAgendaQuery,
  readAgendaSaveRequest,
} from "@antelopejs/interface-dms/base/full-agenda";
import { type AgendaRefusal } from "../save";
import { AgendaStore, type RuleContext } from "../store";
import { eventDays } from "../time";
import {
  READ_ONLY_STORE,
  ROSTER_GROUPS,
  ROSTER_RESOURCES,
  seedRoster,
  storeOfPerson,
} from "./data";
import { AGENDA_ROSTER_API, PageAgendaRoster } from "./page";

function sameDays(event: AgendaEvent, other: AgendaEvent): boolean {
  const days = eventDays(event.start, event.end, event.allDay);
  const others = eventDays(other.start, other.end, other.allDay);
  return days.from <= others.to && others.from <= days.to;
}

/**
 * Why a prestation may not be written: the Luxembourg office rosters its own
 * people, and a person has one prestation a day.
 */
function refusePrestation(
  event: AgendaEvent,
  { before, events }: RuleContext,
): AgendaRefusal | undefined {
  const person = event.resourceIds?.[0] ?? "";
  const touched = [person, ...(before?.resourceIds ?? [])];
  if (touched.some((id) => storeOfPerson(id) === READ_ONLY_STORE)) {
    return {
      message: "The Luxembourg roster is made by the Luxembourg office.",
      field: "resourceIds",
    };
  }
  const clash = events.find(
    (other) =>
      other.id !== event.id &&
      other.resourceIds?.[0] === person &&
      sameDays(event, other),
  );
  return clash
    ? {
        message: `This person already has a prestation that day (${clash.title}).`,
        field: "start",
      }
    : undefined;
}

const store = new AgendaStore(seedRoster, {
  idPrefix: "roster",
  refuse: refusePrestation,
  complete: (event) => ({ ...event, calendarId: event.calendarId ?? "work" }),
});

/**
 * The routes of the "Staff roster" demo: the people and their stores come
 * with the events. The save writes a move to another day or person, and
 * refuses the Luxembourg rows and a second prestation on a person's day.
 */
export class AgendaRosterController extends Controller(AGENDA_ROSTER_API) {
  @AuthUserWithPermission(PageAgendaRoster)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): AgendaData {
    const query = readAgendaQuery(ctx.url.searchParams);
    return {
      events: store.answer(eventsFor(store.events, query)),
      resources: ROSTER_RESOURCES,
      resourceGroups: ROSTER_GROUPS,
    };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageAgendaRoster.agenda.editAction) _user: User,
  ): AgendaSaveResponse {
    return store.save(readAgendaSaveRequest(body));
  }

  @Post("reset")
  reset() {
    store.reset();
    return { reset: true };
  }
}
