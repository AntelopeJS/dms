// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type {
  CalendarField,
  CalendarSaveResponse,
} from "../layers/dms-ui/app/types/calendar.generated";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";
import { CATEGORIES, CRITIQUE, SPRINT } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import {
  all,
  buttonLabelled,
  chipsOf,
  clickAt,
  dragThrough,
  mountCalendar,
  one,
  stubGridGeometry,
  submitForm,
  typeInto,
  useCalendarHarness,
  weekPoint,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const OPTIONS = {
  views: ["week" as const],
  editing: { details: { container: "popover" as const } },
};

const withFields = (fields: CalendarField[]) => ({
  ...OPTIONS,
  editing: { ...OPTIONS.editing, fields },
});

const inputOf = (el: HTMLElement, field: string, nth = 0): HTMLElement => {
  const input = all(one(el, `[data-form-field=${field}]`), "input")[nth];
  if (!input) throw new Error(`The ${field} field has no input ${nth}.`);
  return input;
};

async function editSprint(el: HTMLElement): Promise<void> {
  await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
  await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
}

const shownIn = (el: HTMLElement, field: string, nth = 0): string => {
  const input = inputOf(el, field, nth);
  if (!(input instanceof HTMLInputElement))
    throw new Error(`The ${field} field draws no input.`);
  return input.value;
};

async function createKickoff(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await clickAt(
    one(el, "[data-calendar-grid-body]"),
    weekPoint(1, 15 * 60 + 10),
  );
  await typeInto(inputOf(el, "title"), "Kickoff");
  await typeInto(inputOf(el, "start", 1), "10:30");
  await submitForm(el);
}

describe("a click on an empty slot", () => {
  it("opens the form on that slot, a quarter-hour grid cell, with an hour to run; fails on a click that creates nothing or snaps to another hour", async () => {
    const { el } = await mountCalendar(
      new CalendarRoute({ events: [], categories: CATEGORIES }),
      OPTIONS,
    );
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      weekPoint(1, 15 * 60 + 10),
    );
    expect(shownIn(el, "start", 0)).toBe("2026-10-27");
    expect(shownIn(el, "start", 1)).toBe("15:00");
    expect(shownIn(el, "end", 1)).toBe("16:00");
  });

  it("posts a create with a tempId, the typed title and the time typed in the DMS time input; the end follows the start; fails on a time field that ignores what is typed", async () => {
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    const { el } = await mountCalendar(seen, OPTIONS);
    await createKickoff(el);
    const change = onlyChange(seen.lastPost);
    expect(change).toMatchObject({
      kind: "create",
      patch: {
        title: "Kickoff",
        start: "2026-10-27T10:30:00+01:00",
        end: "2026-10-27T11:30:00+01:00",
        allDay: false,
        categoryId: "design",
      },
    });
    expect(change.tempId).toMatch(/^tmp-/);
    expect(change.id).toBeUndefined();
  });

  it("refuses an empty title under the title field and posts nothing; fails on a form that sends it", async () => {
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      weekPoint(1, 15 * 60 + 10),
    );
    await submitForm(el);
    expect(one(el, "[data-field-error=title]").textContent).toBe(
      "dms.calendar.form.required",
    );
    expect(seen.posts).toHaveLength(0);
  });
});

describe("the category a new event starts in", () => {
  const HOLIDAY = { id: "holiday", label: "Holiday", editable: false };
  const CLIENT = { id: "client", label: "Client" };

  it.each([
    { offered: [HOLIDAY, CLIENT], categoryId: "client" },
    { offered: [HOLIDAY], categoryId: undefined },
  ])(
    "is $categoryId, not the read-only one that comes first (fails when a new event is saved in a category that locks it)",
    async ({ offered, categoryId }) => {
      const seen = new CalendarRoute({ events: [] });
      const { el } = await mountCalendar(seen, {
        ...OPTIONS,
        categories: offered,
      });
      await createKickoff(el);
      expect(onlyChange(seen.lastPost).patch?.categoryId).toBe(categoryId);
    },
  );
});

describe("a new event while its create is on its way", () => {
  it("takes the id the route answered: the change made meanwhile goes to it; fails on a change sent to the temporary id or dropped", async () => {
    const held = Promise.withResolvers<{
      events: Array<{
        id: string;
        tempId?: string;
        title: string;
        start: string;
        end: string;
        revision: string;
      }>;
    }>();
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    seen.willAnswer(held.promise);
    const { el, settle } = await mountCalendar(seen, OPTIONS);
    await createKickoff(el);
    const created = onlyChange(seen.lastPost);
    stubGridGeometry(el);
    await dragThrough(
      one(el, `[data-calendar-occurrence='${created.tempId}']`),
      weekPoint(1, 10 * 60 + 40),
      weekPoint(2, 14 * 60 + 40),
    );
    expect(seen.posts).toHaveLength(1);
    held.resolve({
      events: [
        {
          id: "srv-1",
          tempId: created.tempId,
          title: "Kickoff",
          start: "2026-10-27T10:30:00+01:00",
          end: "2026-10-27T11:30:00+01:00",
          revision: "n1",
        },
      ],
    });
    await settle();
    expect(seen.posts).toHaveLength(2);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      id: "srv-1",
      revision: "n1",
      patch: { start: "2026-10-28T14:30:00+01:00" },
    });
  });
});

describe("a form opened while another event is still being saved", () => {
  it("stays open with what was typed once that save is answered (fails when a late answer closes whichever form is open)", async () => {
    const held = Promise.withResolvers<CalendarSaveResponse>();
    const seen = new CalendarRoute({ events: [SPRINT, CRITIQUE] });
    seen.willAnswer(held.promise);
    const { el, settle } = await mountCalendar(seen, OPTIONS);
    await editSprint(el);
    await typeInto(inputOf(el, "title"), "Sprint kickoff");
    await submitForm(el);
    expect(seen.posts).toHaveLength(1);
    buttonLabelled(el, "dms.calendar.details.close").click();
    await settle();
    await clickAt(one(el, "[data-calendar-occurrence=e2]"), { x: 0, y: 0 });
    await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
    await typeInto(inputOf(el, "title"), "Critique of the week");
    held.resolve({});
    await settle();
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(1);
    expect(shownIn(el, "title")).toBe("Critique of the week");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      id: "e2",
      patch: { title: "Critique of the week" },
    });
  });
});

describe("an edit that the route refuses with a field", () => {
  it("shows the message under that field, puts the event back where it was and raises no toast; fails on a refusal drawn nowhere or an event left at the refused title", async () => {
    const seen = new CalendarRoute({
      events: [SPRINT],
      categories: CATEGORIES,
    });
    seen.willAnswer({
      errors: [{ index: 0, message: "That title is taken", field: "title" }],
    });
    const { el, toasts } = await mountCalendar(seen, OPTIONS);
    await editSprint(el);
    await typeInto(inputOf(el, "title"), "Sprint kickoff");
    await submitForm(el);
    expect(one(el, "[data-field-error=title]").textContent).toBe(
      "That title is taken",
    );
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(1);
    expect(chipsOf(el, "Sprint planning")).toHaveLength(1);
    expect(chipsOf(el, "Sprint kickoff")).toHaveLength(0);
    expect(toasts.filter((toast) => toast.color === "warning")).toHaveLength(0);
  });

  it("raises the refusal in a toast when the form closed meanwhile: an edit saved behind a drag still written; fails on a refusal that names a field and is shown nowhere", async () => {
    const dragAnswer = Promise.withResolvers<Record<string, never>>();
    const seen = new CalendarRoute({
      events: [SPRINT],
      categories: CATEGORIES,
    });
    seen.willAnswer(dragAnswer.promise);
    seen.willAnswer({
      errors: [{ index: 0, message: "That title is taken", field: "title" }],
    });
    const { el, settle, toasts } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-calendar-occurrence=e1]"),
      weekPoint(0, 9 * 60 + 10),
      weekPoint(1, 11 * 60 + 10),
    );
    await editSprint(el);
    await typeInto(inputOf(el, "title"), "Sprint kickoff");
    await submitForm(el);
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(0);
    dragAnswer.resolve({});
    await settle();
    expect(seen.posts).toHaveLength(2);
    expect(toasts.filter((toast) => toast.color === "warning")).toMatchObject([
      { description: "That title is taken" },
    ]);
  });

  it("raises the refusal of a drag in a toast and leaves it out of the form of another event; fails on a form that shows a refusal of a change that is not its own", async () => {
    const dragAnswer = Promise.withResolvers<CalendarSaveResponse>();
    const seen = new CalendarRoute({
      events: [SPRINT, CRITIQUE],
      categories: CATEGORIES,
    });
    seen.willAnswer(dragAnswer.promise);
    const { el, settle, toasts } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-calendar-occurrence=e1]"),
      weekPoint(0, 9 * 60 + 10),
      weekPoint(1, 11 * 60 + 10),
    );
    await clickAt(one(el, "[data-calendar-occurrence=e2]"), { x: 0, y: 0 });
    await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
    dragAnswer.resolve({
      errors: [
        { index: 0, message: "A meeting ends by 21:00", field: "title" },
      ],
    });
    await settle();
    expect(all(el, "[data-calendar-event-form]")).toHaveLength(1);
    expect(all(el, "[data-field-error]")).toHaveLength(0);
    expect(toasts.filter((toast) => toast.color === "warning")).toMatchObject([
      { description: "A meeting ends by 21:00" },
    ]);
  });

  it("saves the edit once the field is corrected: one update with the new title and the old one as previous", async () => {
    const seen = new CalendarRoute({
      events: [SPRINT],
      categories: CATEGORIES,
    });
    seen.willAnswer({
      errors: [{ index: 0, message: "That title is taken", field: "title" }],
    });
    const { el } = await mountCalendar(seen, OPTIONS);
    await editSprint(el);
    await typeInto(inputOf(el, "title"), "Sprint kickoff");
    await submitForm(el);
    await typeInto(inputOf(el, "title"), "Kickoff of the sprint");
    await submitForm(el);
    expect(seen.posts).toHaveLength(2);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "update",
      id: "e1",
      patch: { title: "Kickoff of the sprint" },
      previous: { title: "Sprint planning" },
    });
  });
});

describe("an edit from a text to another that a browser reads as the same date", () => {
  it.each([
    ["title", { title: "Table 4" }, { title: "Terrace 4" }],
    ["spot", { data: { spot: "Table 4" } }, { data: { spot: "Terrace 4" } }],
  ])(
    "posts the new text of the %s field; fails on a form that compares any text as a date and closes without saving",
    async (field, held, patch) => {
      const seen = new CalendarRoute({
        events: [{ ...SPRINT, ...held }],
        categories: CATEGORIES,
      });
      const { el } = await mountCalendar(
        seen,
        withFields([{ id: "title" }, { id: "spot" }]),
      );
      await editSprint(el);
      await typeInto(inputOf(el, field), "Terrace 4");
      await submitForm(el);
      expect(seen.posts).toHaveLength(1);
      expect(onlyChange(seen.lastPost).patch).toEqual(patch);
    },
  );
});

async function fillDueDay(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await clickAt(
    one(el, "[data-calendar-grid-body]"),
    weekPoint(1, 15 * 60 + 10),
  );
  await typeInto(inputOf(el, "title"), "Report");
  await typeInto(inputOf(el, "due", 0), "2026-10-30");
}

describe("a datetime field of the form", () => {
  const dueField = (required: boolean) => ({
    id: "due",
    kind: "datetime" as const,
    label: "Due",
    required,
  });

  it.each([true, false])(
    "refuses a day with no time under the field, required %s, and posts nothing; fails on a form that saves the day as an empty value",
    async (required) => {
      const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
      const { el } = await mountCalendar(
        seen,
        withFields([
          { id: "title" },
          { id: "start" },
          { id: "end" },
          dueField(required),
        ]),
      );
      await fillDueDay(el);
      await submitForm(el);
      expect(one(el, "[data-field-error=due]").textContent).toBe(
        "dms.calendar.form.time_required",
      );
      expect(seen.posts).toHaveLength(0);
    },
  );

  it("tells a required field left empty it is required, not that its time is missing; fails on the wrong refusal", async () => {
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    const { el } = await mountCalendar(
      seen,
      withFields([
        { id: "title" },
        { id: "start" },
        { id: "end" },
        dueField(true),
      ]),
    );
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      weekPoint(1, 15 * 60 + 10),
    );
    await typeInto(inputOf(el, "title"), "Report");
    await submitForm(el);
    expect(one(el, "[data-field-error=due]").textContent).toBe(
      "dms.calendar.form.required",
    );
    expect(seen.posts).toHaveLength(0);
  });

  it("saves the day and the time as one instant in the calendar's zone once the time is typed; fails on a time that is dropped", async () => {
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    const { el } = await mountCalendar(
      seen,
      withFields([
        { id: "title" },
        { id: "start" },
        { id: "end" },
        dueField(true),
      ]),
    );
    await fillDueDay(el);
    await typeInto(inputOf(el, "due", 1), "09:00");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "create",
      patch: { data: { due: "2026-10-30T09:00:00+01:00" } },
    });
  });

  it("saves a create while an optional field is left empty, with no value for it; fails on an error on a field the user did not touch", async () => {
    const seen = new CalendarRoute({ events: [], categories: CATEGORIES });
    const { el } = await mountCalendar(
      seen,
      withFields([
        { id: "title" },
        { id: "start" },
        { id: "end" },
        dueField(false),
      ]),
    );
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      weekPoint(1, 15 * 60 + 10),
    );
    await typeInto(inputOf(el, "title"), "Report");
    await submitForm(el);
    expect(all(el, "[data-field-error]")).toHaveLength(0);
    expect(onlyChange(seen.lastPost).patch?.data?.due ?? null).toBeNull();
  });

  it("leaves a stored time without an offset as it is when only the title changes; fails on a form that reads it in the browser's zone and rewrites it", async () => {
    const seen = new CalendarRoute({
      events: [{ ...SPRINT, data: { due: "2026-10-27T09:00" } }],
      categories: CATEGORIES,
    });
    const { el } = await mountCalendar(
      seen,
      withFields([{ id: "title" }, dueField(false)]),
    );
    await editSprint(el);
    await typeInto(inputOf(el, "title"), "Sprint kickoff");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch).toEqual({
      title: "Sprint kickoff",
    });
  });
});

async function openOnTuesday(seen: CalendarRoute): Promise<HTMLElement> {
  const { el } = await mountCalendar(seen, OPTIONS);
  stubGridGeometry(el);
  await clickAt(
    one(el, "[data-calendar-grid-body]"),
    weekPoint(1, 15 * 60 + 10),
  );
  return el;
}

describe("the time of the form's start and end", () => {
  afterEach(() => setRegionalPreferencesSource(() => ({})));

  const empty = () => new CalendarRoute({ events: [], categories: CATEGORIES });

  it.each([
    ["25:00", "23:59"],
    ["-1:00", "00:00"],
    ["1d", "23:59"],
  ])(
    "reads a start typed %s as %s on the day shown, never as another day or a duration; fails on a time input that reads a duration",
    async (typed, shown) => {
      const el = await openOnTuesday(empty());
      await typeInto(inputOf(el, "start", 1), typed);
      expect(shownIn(el, "start", 0)).toBe("2026-10-27");
      expect(shownIn(el, "start", 1)).toBe(shown);
    },
  );

  it("shows midnight as 00:00 and 12:30 as 12:30; fails on a time shown as a duration (0 ms, 12 h 30 min)", async () => {
    const el = await openOnTuesday(empty());
    await typeInto(inputOf(el, "start", 1), "0:00");
    expect(shownIn(el, "start", 1)).toBe("00:00");
    await typeInto(inputOf(el, "start", 1), "12:30");
    expect(shownIn(el, "start", 1)).toBe("12:30");
  });

  it("posts the start typed 25:00 on the day shown, at 23:59; fails on a start that lands on the next day", async () => {
    const seen = empty();
    const el = await openOnTuesday(seen);
    await typeInto(inputOf(el, "title"), "Late");
    await typeInto(inputOf(el, "start", 1), "25:00");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch?.start).toBe(
      "2026-10-27T23:59:00+01:00",
    );
  });

  it("shows the time the way a reader with a 12-hour clock writes it, and reads it back as typed; fails on a 12-hour time read as another hour or dropped", async () => {
    setRegionalPreferencesSource(() => ({ timeFormat: "h12" }));
    const seen = empty();
    const el = await openOnTuesday(seen);
    expect(shownIn(el, "start", 1)).toBe("03:00 pm");
    await typeInto(inputOf(el, "title"), "Tea");
    await typeInto(inputOf(el, "start", 1), "4:45 pm");
    expect(shownIn(el, "start", 1)).toBe("04:45 pm");
    await typeInto(inputOf(el, "end", 1), "12:15 am");
    expect(shownIn(el, "end", 1)).toBe("12:15 am");
    await typeInto(inputOf(el, "end", 1), "6:00 pm");
    await submitForm(el);
    expect(onlyChange(seen.lastPost).patch).toMatchObject({
      start: "2026-10-27T16:45:00+01:00",
      end: "2026-10-27T18:00:00+01:00",
    });
  });
});
