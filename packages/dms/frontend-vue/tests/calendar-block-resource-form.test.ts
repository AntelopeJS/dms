// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CATEGORIES, SPRINT } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import type {
  CalendarEvent,
  CalendarResource,
} from "../layers/dms-ui/app/types/calendar.generated";
import {
  all,
  clickAt,
  mountCalendar,
  one,
  submitForm,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const RESOURCES: CalendarResource[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
  { id: "room-c", label: "Room C" },
];

const OPTIONS = {
  views: ["week" as const],
  editing: { details: { container: "popover" as const } },
  resources: { items: RESOURCES },
};

const planned = { ...SPRINT, resourceIds: ["room-a"] };

async function editSprint(el: HTMLElement): Promise<void> {
  await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
  await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
}

const pick = (el: HTMLElement, resource: string) =>
  clickAt(one(el, `[data-form-field=resourceIds] [data-option=${resource}]`), {
    x: 0,
    y: 0,
  });

const route = (event: CalendarEvent = planned) =>
  new CalendarRoute({ events: [event], categories: CATEGORIES });

describe("the resourceIds field of the details form", () => {
  it("is a multiple select of the resources in the default form: fails on a single select or a form without the field", async () => {
    const { el } = await mountCalendar(route(), OPTIONS);
    await editSprint(el);
    const field = one(el, "[data-form-field=resourceIds]");
    expect(one(field, "[data-stub=DmsInputSelect]").dataset.multiple).toBe(
      "true",
    );
    expect(
      all(field, "[data-option]").map((option) => option.textContent),
    ).toEqual(["Room A", "Room B", "Room C"]);
    expect(one(field, "[data-option=room-a]").ariaPressed).toBe("true");
  });

  it("is left out of the default form when the calendar has no resource: fails on a form that always shows it", async () => {
    const { el } = await mountCalendar(route(), {
      ...OPTIONS,
      resources: undefined,
    });
    await editSprint(el);
    expect(el.querySelector("[data-form-field=resourceIds]")).toBeNull();
  });

  it("is shown when the route answers the resources: fails on a form that reads the block's resources only", async () => {
    const seen = new CalendarRoute({
      events: [planned],
      categories: CATEGORIES,
      resources: RESOURCES,
    });
    const { el } = await mountCalendar(seen, {
      ...OPTIONS,
      resources: undefined,
    });
    await editSprint(el);
    expect(all(el, "[data-form-field=resourceIds] [data-option]")).toHaveLength(
      3,
    );
  });

  it("posts the picked list as patch.resourceIds of the update, with the list it replaces as previous: fails on a form that posts the one id clicked or no previous", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS);
    await editSprint(el);
    await pick(el, "room-b");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "update",
      id: "e1",
      patch: { resourceIds: ["room-a", "room-b"] },
      previous: { resourceIds: ["room-a"] },
    });
  });

  it("posts [] when the last resource is unpicked, so an event can be planned on none: fails on a form that sends nothing for an empty list", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS);
    await editSprint(el);
    await pick(el, "room-a");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: { resourceIds: [] },
      previous: { resourceIds: ["room-a"] },
    });
  });

  it("sends the resources of an event that had none with an empty previous, so Undo clears them: fails on a previous that lacks resourceIds", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, OPTIONS);
    await editSprint(el);
    await pick(el, "room-c");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: { resourceIds: ["room-c"] },
      previous: { resourceIds: [] },
    });
  });

  it("posts no resourceIds when the form leaves them as they were: fails on a form that resends an empty list for an event on no resource", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, OPTIONS);
    await editSprint(el);
    const title = one(el, "[data-form-field=title] input");
    if (!(title instanceof HTMLInputElement))
      throw new Error("No title input.");
    title.value = "Sprint kickoff";
    title.dispatchEvent(new Event("input", { bubbles: true }));
    await submitForm(el);
    const { patch } = onlyChange(seen.lastPost);
    expect(patch).toMatchObject({ title: "Sprint kickoff" });
    expect(patch).not.toHaveProperty("resourceIds");
  });
});

describe("the details of an event planned on resources", () => {
  it("name its resources in the read view, in the order planned: fails on a read view that leaves them out or shows their ids", async () => {
    const { el } = await mountCalendar(
      route({ ...SPRINT, resourceIds: ["room-c", "room-a", "gone"] }),
      OPTIONS,
    );
    await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
    expect(
      one(el, "[data-calendar-details-resources]").textContent.trim(),
    ).toBe("Room C, Room A");
  });

  it("draw no resource line for an event planned on none: fails on an empty line", async () => {
    const { el } = await mountCalendar(route(SPRINT), OPTIONS);
    await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
    expect(el.querySelector("[data-calendar-details-resources]")).toBeNull();
  });
});
