import { expect, test } from "@antelopejs/dms/e2e";

const BOOKINGS_PAGE = "/calendar/calendar-bookings";
const BOOKINGS_API = "/api/playground/calendar/bookings";
const BOOKINGS_ZONE = "Europe/Brussels";
const BOOKING_TITLE = "Room booking";
const GUEST_NAME = "Ada Lovelace";
const GUEST_ID = "ada";
const TYPED_LETTERS = "ad";

interface Proposal {
  start: string;
  end: string;
  resourceIds: string[];
  message: string;
}

interface BookingRow {
  title: string;
  start: string;
  end?: string;
  resourceIds?: string[];
  data?: { guestId?: string };
}

function isProposal(body: unknown): body is Proposal {
  return (
    typeof body === "object" &&
    body !== null &&
    "start" in body &&
    typeof body.start === "string" &&
    "end" in body &&
    typeof body.end === "string" &&
    "resourceIds" in body &&
    Array.isArray(body.resourceIds) &&
    "message" in body &&
    typeof body.message === "string"
  );
}

function isBookingList(body: unknown): body is { events: BookingRow[] } {
  return (
    typeof body === "object" &&
    body !== null &&
    "events" in body &&
    Array.isArray(body.events)
  );
}

function bookingDay(instant: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BOOKINGS_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}

function timeShownIn(instant: string): RegExp {
  const parts = new Map(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: BOOKINGS_ZONE,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  const hour = Number(parts.get("hour"));
  const clock12 = String(hour % 12 || 12).padStart(2, "0");
  const clock24 = String(hour).padStart(2, "0");
  return new RegExp(`^(?:${clock24}|${clock12}):${parts.get("minute")}`);
}

test(
  "a user books the first free hour for a guest found by typing two letters and finds it after a reload; fails on a form off the proposal, a plan key left in the URL, or a guest not saved",
  { tag: "@smoke" },
  async ({ adminPage, dms }) => {
    const reset = await dms.api("reset the bookings", {
      method: "POST",
      path: `${BOOKINGS_API}/reset`,
    });
    expect(reset.status).toBe(200);

    await adminPage.goto(BOOKINGS_PAGE);
    const answered = adminPage.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `${BOOKINGS_API}/proposal` &&
        response.request().method() === "GET",
    );
    await adminPage
      .getByRole("button", { name: "First free hour", exact: true })
      .click();
    const proposal: unknown = await (await answered).json();
    if (!isProposal(proposal)) throw new Error("no proposal answered");

    const form = adminPage.locator("[data-calendar-event-form]");
    await expect(form).toBeVisible();
    await expect(adminPage).not.toHaveURL(/[?&]plan=/);
    await expect(
      adminPage
        .locator('[data-slot="title"]')
        .getByText(proposal.message, { exact: true }),
    ).toBeVisible();
    await expect(form.getByLabel("Title")).toHaveValue(BOOKING_TITLE);
    await expect(form.getByLabel("Start time")).toHaveValue(
      timeShownIn(proposal.start),
    );
    await expect(form.getByLabel("End time")).toHaveValue(
      timeShownIn(proposal.end),
    );
    const [room] = proposal.resourceIds;
    if (!room) throw new Error("the proposal names no room");
    await expect(
      form.locator('[data-calendar-field="resourceIds"]'),
    ).toContainText(new RegExp(room, "i"));

    await form
      .locator('[data-calendar-field="guestId"]')
      .getByRole("button")
      .click();
    await adminPage.keyboard.type(TYPED_LETTERS);
    await adminPage.getByRole("option", { name: GUEST_NAME }).click();
    await expect(form.locator('[data-calendar-field="guestId"]')).toContainText(
      GUEST_NAME,
    );
    await form.locator("[data-calendar-form-save]").click();
    await expect(form).toBeHidden();

    await adminPage.reload();
    await expect(adminPage).not.toHaveURL(/[?&]plan=/);
    const chip = adminPage.getByRole("button", {
      name: new RegExp(`^${BOOKING_TITLE}, `),
    });
    await expect(chip).toHaveCount(1);
    await chip.click();
    await expect(
      adminPage.locator("[data-calendar-details-view]"),
    ).toContainText(GUEST_NAME);

    const day = bookingDay(proposal.start);
    const answer = await dms.api("read the bookings of the proposed day", {
      method: "GET",
      path: `${BOOKINGS_API}/events?from=${day}&to=${day}`,
    });
    if (!isBookingList(answer.body)) throw new Error("no event list answered");
    const saved = answer.body.events.filter(
      (event) => event.title === BOOKING_TITLE,
    );
    expect(
      saved.map((event) => ({
        start: Date.parse(event.start),
        end: event.end && Date.parse(event.end),
        resourceIds: event.resourceIds,
        guestId: event.data?.guestId,
      })),
    ).toEqual([
      {
        start: Date.parse(proposal.start),
        end: Date.parse(proposal.end),
        resourceIds: proposal.resourceIds,
        guestId: GUEST_ID,
      },
    ]);
  },
);
