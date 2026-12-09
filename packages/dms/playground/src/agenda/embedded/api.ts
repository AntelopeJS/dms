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
import { timeOf } from "../time";
import { onCallData, seedBookings } from "./data";
import {
  AGENDA_EMBEDDED_API,
  PageAgendaEmbedded,
  bookingsAgenda,
  roomScheduleModal,
} from "./page";

function overlaps(event: AgendaEvent, other: AgendaEvent): boolean {
  if (!event.end || !other.end || other.id === event.id) return false;
  return (
    Date.parse(event.start) < Date.parse(other.end) &&
    Date.parse(other.start) < Date.parse(event.end)
  );
}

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
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(bookingsAgenda.editAction) _user: User,
  ): AgendaSaveResponse {
    return store.save(readAgendaSaveRequest(body));
  }

  /** The save of the modal and drawer agendas, which share the page's `edit`. */
  @Post("header-save")
  saveFromHeader(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(roomScheduleModal.editAction) _user: User,
  ): AgendaSaveResponse {
    return store.save(readAgendaSaveRequest(body));
  }

  /** The IT on-call turns, read-only, computed from the current week on each read. */
  @Get("on-call")
  onCall(): AgendaData {
    return onCallData();
  }

  @Post("reset")
  reset(@AuthUserWithPermission(bookingsAgenda.editAction) _user: User) {
    store.reset();
    return { reset: true };
  }
}
