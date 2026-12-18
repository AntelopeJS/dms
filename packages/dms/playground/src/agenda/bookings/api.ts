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
  AgendaProposal,
} from "@antelopejs/interface-dms/base/full-agenda-types";
import type { AgendaSaveResponse } from "@antelopejs/interface-dms/base/full-agenda-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import { eventsFor } from "../query";
import {
  readAgendaQuery,
  readAgendaSaveRequest,
} from "@antelopejs/interface-dms/base/full-agenda";
import { actionId, badRequest, missing } from "../save";
import { AgendaStore } from "../store";
import {
  BOOKED,
  BOOKING_GUESTS,
  BOOKING_HOSTS,
  checkedIn,
  seedRoomBookings,
} from "./data";
import {
  AGENDA_BOOKINGS_API,
  AGENDA_BOOKINGS_TOPIC,
  BOOKINGS_PLAN_PARAM,
  PageAgendaBookings,
} from "./page";
import { firstFreeHour, refuseBooking } from "./rules";

const CHANGED = "changed";

const store = new AgendaStore(seedRoomBookings, {
  idPrefix: "bookings",
  refuse: refuseBooking,
  complete: (booking) => ({
    ...booking,
    calendarId: booking.calendarId ?? BOOKING_HOSTS[0]?.id,
    data: { status: BOOKED, ...booking.data },
  }),
});

/**
 * The routes of the "Room bookings" demo: bookings of four rooms, the guests
 * a booking is made for, the proposal of the first free hour, and the
 * check-in. The save refuses a booking without a room, in a taken room or for
 * a guest on hold, each under the field it is about.
 */
export class AgendaBookingsController extends Controller(AGENDA_BOOKINGS_API) {
  @AuthUserWithPermission(PageAgendaBookings)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): AgendaData {
    const query = readAgendaQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Get("guests")
  guests(@Context() ctx: RequestContext) {
    const params = ctx.url.searchParams;
    const ids = params.getAll("ids");
    const search = (params.get("search") ?? "").trim().toLowerCase();
    const results = BOOKING_GUESTS.filter(({ id, name }) =>
      ids.length > 0 ? ids.includes(id) : name.toLowerCase().includes(search),
    ).map(({ id, name }) => ({ id, name }));
    return { results, total: results.length };
  }

  @Get("proposal")
  proposal(@Context() ctx: RequestContext): AgendaProposal {
    if (!ctx.url.searchParams.get(BOOKINGS_PLAN_PARAM)) {
      throw badRequest(`Expected ?${BOOKINGS_PLAN_PARAM}=next.`);
    }
    const slot = firstFreeHour(store.events, new Date());
    if (!slot) throw missing("No room is free in the next two weeks.");
    return slot;
  }

  @Post("save")
  async save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageAgendaBookings.agenda.editAction) _user: User,
  ): Promise<AgendaSaveResponse> {
    const answer = store.save(readAgendaSaveRequest(body));
    if (answer.events?.length || answer.removed?.length) {
      await PublishMessage(AGENDA_BOOKINGS_TOPIC, CHANGED);
    }
    return answer;
  }

  @Post("check-in")
  async checkIn(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(PageAgendaBookings.agenda.editAction) _user: User,
  ) {
    const booking = store.find(actionId(ctx.url.searchParams));
    if (!booking) throw missing("This booking no longer exists.");
    store.put(checkedIn(booking));
    await PublishMessage(AGENDA_BOOKINGS_TOPIC, CHANGED);
    return { message: `${booking.title} is checked in` };
  }

  @Post("reset")
  async reset(
    @AuthUserWithPermission(PageAgendaBookings.agenda.editAction) _user: User,
  ) {
    store.reset();
    await PublishMessage(AGENDA_BOOKINGS_TOPIC, CHANGED);
    return { reset: true };
  }
}
