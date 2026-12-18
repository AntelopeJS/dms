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
  CalendarProposal,
} from "@antelopejs/interface-dms/base/calendar-types";
import type { CalendarSaveResponse } from "@antelopejs/interface-dms/base/calendar-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import { eventsFor } from "../query";
import {
  readCalendarQuery,
  readCalendarSaveRequest,
} from "@antelopejs/interface-dms/base/calendar";
import { actionId, badRequest, missing } from "../save";
import { CalendarStore } from "../store";
import {
  BOOKED,
  BOOKING_GUESTS,
  BOOKING_HOSTS,
  checkedIn,
  seedRoomBookings,
} from "./data";
import {
  CALENDAR_BOOKINGS_API,
  CALENDAR_BOOKINGS_TOPIC,
  BOOKINGS_PLAN_PARAM,
  PageCalendarBookings,
} from "./page";
import { firstFreeHour, refuseBooking } from "./rules";

const CHANGED = "changed";

const store = new CalendarStore(seedRoomBookings, {
  idPrefix: "bookings",
  refuse: refuseBooking,
  complete: (booking) => ({
    ...booking,
    categoryId: booking.categoryId ?? BOOKING_HOSTS[0]?.id,
    data: { status: BOOKED, ...booking.data },
  }),
});

/**
 * The routes of the "Room bookings" demo: bookings of four rooms, the guests
 * a booking is made for, the proposal of the first free hour, and the
 * check-in. The save refuses a booking without a room, in a taken room or for
 * a guest on hold, each under the field it is about.
 */
export class CalendarBookingsController extends Controller(
  CALENDAR_BOOKINGS_API,
) {
  @AuthUserWithPermission(PageCalendarBookings)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): CalendarData {
    const query = readCalendarQuery(ctx.url.searchParams);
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
  proposal(@Context() ctx: RequestContext): CalendarProposal {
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
    @AuthUserWithPermission(PageCalendarBookings.calendar.editAction)
    _user: User,
  ): Promise<CalendarSaveResponse> {
    const answer = store.save(readCalendarSaveRequest(body));
    if (answer.events?.length || answer.removed?.length) {
      await PublishMessage(CALENDAR_BOOKINGS_TOPIC, CHANGED);
    }
    return answer;
  }

  @Post("check-in")
  async checkIn(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(PageCalendarBookings.calendar.editAction)
    _user: User,
  ) {
    const booking = store.find(actionId(ctx.url.searchParams));
    if (!booking) throw missing("This booking no longer exists.");
    store.put(checkedIn(booking));
    await PublishMessage(CALENDAR_BOOKINGS_TOPIC, CHANGED);
    return { message: `${booking.title} is checked in` };
  }

  @Post("reset")
  async reset(
    @AuthUserWithPermission(PageCalendarBookings.calendar.editAction)
    _user: User,
  ) {
    store.reset();
    await PublishMessage(CALENDAR_BOOKINGS_TOPIC, CHANGED);
    return { reset: true };
  }
}
