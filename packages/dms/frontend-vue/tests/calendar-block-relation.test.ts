// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import {
  CalendarRoute,
  GUESTS_URL,
  onlyChange,
} from "./fixtures/calendarRoute";
import type { CalendarField } from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  clickAt,
  mountCalendar,
  one,
  stubGridGeometry,
  submitForm,
  typeInto,
  useCalendarHarness,
  weekPoint,
  fieldInput,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const GUEST: CalendarField = {
  id: "guestId",
  kind: "relation",
  label: "Guest",
  placeholder: "Find a guest",
  relation: {
    searchUrl: GUESTS_URL,
    keyMapping: { label: "name", value: "id" },
  },
};

const options = (guest: CalendarField = GUEST) => ({
  views: ["week" as const],
  editing: {
    details: { container: "popover" as const },
    fields: [{ id: "title" }, { id: "start" }, { id: "end" }, guest],
  },
});

const ADA = { id: "g1", name: "Ada Lovelace" };
const withGuest = { ...SPRINT, data: { guestId: "g1" } };

function route(...events: Array<typeof SPRINT>): CalendarRoute {
  const seen = new CalendarRoute({ events, categories: CATEGORIES });
  seen.guests = [ADA];
  return seen;
}

async function newBooking(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await clickAt(
    one(el, "[data-calendar-grid-body]"),
    weekPoint(1, 15 * 60 + 10),
  );
  await typeInto(fieldInput(el, "title"), "Visit");
}

async function openForm(el: HTMLElement): Promise<void> {
  await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
  await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
}

const picker = (el: HTMLElement) =>
  one(el, "[data-form-field=guestId] [data-stub=DmsInputRelation]");

describe("a relation field in the form", () => {
  it("draws the DMS relation picker with the route and the keys of a result, in a popover that has no Suspense of its own; fails on a plain text input or a picker given no route", async () => {
    const { el } = await mountCalendar(route(), options());
    await newBooking(el);
    const stub = picker(el);
    expect(stub.dataset.searchUrl).toBe(GUESTS_URL);
    expect(stub.dataset.keyMapping).toBe('{"label":"name","value":"id"}');
    expect(stub.dataset.placeholder).toBe("Find a guest");
  });

  it("holds the id the event keeps under the field: the picker opens on it; fails on a form that starts the field empty", async () => {
    const { el } = await mountCalendar(route(withGuest), options());
    await openForm(el);
    expect(picker(el).dataset.value).toBe("g1");
  });

  it("posts the id of the pick as data.guestId of the create; fails on a post that sends the label or leaves the field out", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, options());
    await newBooking(el);
    await clickAt(one(picker(el), "[data-pick=g1]"), { x: 0, y: 0 });
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "create",
      patch: { data: { guestId: "g1" } },
    });
  });

  it("posts null when the pick is cleared, with the id it replaces as previous; fails on a clear that keeps the old id or sends nothing", async () => {
    const seen = route(withGuest);
    const { el } = await mountCalendar(seen, options());
    await openForm(el);
    await clickAt(one(picker(el), "[data-clear]"), { x: 0, y: 0 });
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "update",
      id: "e1",
      patch: { data: { guestId: null } },
      previous: { data: { guestId: "g1" } },
    });
  });

  it("refuses a required field left empty under the field, and posts nothing; fails on a form that saves a booking without its guest", async () => {
    const seen = route();
    const { el } = await mountCalendar(
      seen,
      options({ ...GUEST, required: true }),
    );
    await newBooking(el);
    await submitForm(el);
    expect(one(el, "[data-field-error=guestId]").textContent).toBe(
      "dms.calendar.form.required",
    );
    expect(seen.posts).toHaveLength(0);
  });

  it("shows a refusal of the route that names the field under it, keeps the form open and raises no toast; fails on a refusal drawn under no field or in a toast", async () => {
    const seen = route();
    seen.willAnswer({
      errors: [
        { index: 0, message: "That guest is on hold", field: "guestId" },
      ],
    });
    const { el, toasts } = await mountCalendar(seen, options());
    await newBooking(el);
    await clickAt(one(picker(el), "[data-pick=g1]"), { x: 0, y: 0 });
    await submitForm(el);
    expect(one(el, "[data-field-error=guestId]").textContent).toBe(
      "That guest is on hold",
    );
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(1);
    expect(toasts.filter((toast) => toast.color === "warning")).toHaveLength(0);
  });
});

describe("a relation field in the read view", () => {
  it("names the record by the label the route answers with ?ids=, read by the mapped value key; fails on a view that shows the raw id or reads without the key mapping", async () => {
    const seen = route(withGuest);
    const { el } = await mountCalendar(seen, options());
    await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
    expect(
      one(el, "[data-calendar-details-field=guestId]").textContent,
    ).toContain("Ada Lovelace");
    expect(seen.guestReads).toEqual([{ ids: ["g1"], idKey: "id", limit: 1 }]);
  });

  it("reads Not found, with the id as its title, for a record the route does not answer; fails on a view that shows nothing or the label of another record", async () => {
    const seen = route({ ...SPRINT, data: { guestId: "gone" } });
    const { el } = await mountCalendar(seen, options());
    await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
    const missing = one(el, "[data-calendar-relation-missing]");
    expect(missing.textContent).toContain("dms.form.relation.not_found");
    expect(missing.title).toBe("gone");
  });

  it("leaves out the row of an event that holds no record; fails on a row that reads Not found for an empty field", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, options());
    await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
    expect(
      el.querySelector("[data-calendar-details-field=guestId]"),
    ).toBeNull();
    expect(seen.guestReads).toHaveLength(0);
  });
});
