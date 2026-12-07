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
import type {
  AgendaSaveRequest,
  AgendaSaveResponse,
} from "@antelopejs/interface-dms/base/full-agenda-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventsFor, readAgendaQuery } from "../query";
import { type AgendaRefusal, readAgendaSave } from "../save";
import { AgendaStore, type RuleContext } from "../store";
import { timeOf } from "../time";
import { onCallData, seedBookings } from "./data";
import { AGENDA_EMBEDDED_API, PageAgendaEmbedded } from "./page";

function overlaps(event: AgendaEvent, other: AgendaEvent): boolean {
  if (!event.end || !other.end || other.id === event.id) return false;
  return (
    Date.parse(event.start) < Date.parse(other.end) &&
    Date.parse(other.start) < Date.parse(event.end)
  );
}

/** Why a booking may not be written: it needs a title and a room, free at that time. */
function refuseBooking(
  event: AgendaEvent,
  { events }: RuleContext,
): AgendaRefusal | undefined {
  if (!event.title.trim()) {
    return { message: "Give the booking a title.", field: "title" };
  }
  if (!event.location) {
    return { message: "Pick a room.", field: "location" };
  }
  const taken = events.find(
    (other) => other.location === event.location && overlaps(event, other),
  );
  if (!taken?.end) return undefined;
  return {
    message: `${event.location} is already booked from ${timeOf(taken.start)} to ${timeOf(taken.end)} (${taken.title}).`,
    field: "location",
  };
}

const store = new AgendaStore(seedBookings, {
  idPrefix: "room",
  refuse: refuseBooking,
  complete: (event) => ({
    ...event,
    calendarId: event.calendarId ?? "product",
  }),
});

/**
 * The routes of the "Containers" demo: the office's room bookings, shared by
 * the agendas of the grid column, the modal and the drawer. The save refuses
 * a room booked twice at once.
 */
export class AgendaEmbeddedController extends Controller(AGENDA_EMBEDDED_API) {
  @AuthUserWithPermission(PageAgendaEmbedded)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): AgendaData {
    const query = readAgendaQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  save(@JSONBody() body: AgendaSaveRequest): AgendaSaveResponse {
    return store.save(readAgendaSave(body));
  }

  /** The IT on-call turns, read-only, computed from the current week on each read. */
  @Get("on-call")
  onCall(): AgendaData {
    return onCallData();
  }

  @Post("reset")
  reset() {
    store.reset();
    return { reset: true };
  }
}
