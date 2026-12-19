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
  dragThrough,
  gridPoint,
  mountCalendar,
  one,
  pressToast,
  stubGridGeometry,
  submitForm,
  toastOffering,
  typeInto,
  useCalendarHarness,
} from "./fixtures/calendarHarness";

useCalendarHarness();

const ROOMS: CalendarResource[] = [
  { id: "room-a", label: "Room A" },
  { id: "room-b", label: "Room B" },
  { id: "room-c", label: "Room C" },
  { id: "vault", label: "Vault", editable: false },
];

const onA: CalendarEvent = { ...SPRINT, resourceIds: ["room-a"] };
const shared: CalendarEvent = {
  id: "shared",
  title: "Design review",
  start: "2026-10-26T14:00:00+01:00",
  end: "2026-10-26T15:00:00+01:00",
  resourceIds: ["room-a", "room-b"],
};
const sealed: CalendarEvent = {
  id: "sealed",
  title: "Audit",
  start: "2026-10-26T16:00:00+01:00",
  end: "2026-10-26T17:00:00+01:00",
  resourceIds: ["vault"],
};

const OPTIONS = {
  views: ["resources" as const],
  resources: { items: ROOMS },
  editing: { details: { container: "popover" as const } },
};
const COLUMNS = ROOMS.length;
const column = (id: string) => ROOMS.findIndex((room) => room.id === id);
const at = (id: string, minutes: number) =>
  gridPoint(COLUMNS, column(id), minutes);

const route = (...events: CalendarEvent[]) =>
  new CalendarRoute({ events, categories: CATEGORIES });
const chip = (el: HTMLElement, resource: string, id: string) =>
  one(
    el,
    `[data-calendar-resource=${resource}] [data-calendar-occurrence=${id}]`,
  );
const chipsIn = (el: HTMLElement, resource: string) =>
  all(
    el,
    `[data-calendar-resource=${resource}] [data-calendar-occurrence]`,
  ).map((found) => found.dataset.calendarOccurrence);

describe("a drag across resources", () => {
  it("posts one move whose patch.resourceIds replaces the resource it left and whose previous.resourceIds is the ids before: fails on a move that leaves resourceIds out or sends the target alone without previous", async () => {
    const seen = route(onA);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "e1"),
      at("room-a", 9 * 60 + 10),
      at("room-c", 11 * 60 + 10),
    );
    expect(seen.posts).toHaveLength(1);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      id: "e1",
      patch: {
        start: "2026-10-26T11:00:00+01:00",
        end: "2026-10-26T12:00:00+01:00",
        resourceIds: ["room-c"],
      },
      previous: {
        start: "2026-10-26T09:00:00+01:00",
        resourceIds: ["room-a"],
      },
    });
  });

  it("replaces the id of the copy dragged and keeps the others, in place: fails on a move that replaces every id or drops the other resource", async () => {
    const seen = route(shared);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-b", "shared"),
      at("room-b", 14 * 60 + 10),
      at("room-c", 14 * 60 + 10),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: { resourceIds: ["room-a", "room-c"] },
      previous: { resourceIds: ["room-a", "room-b"] },
    });
  });
});

describe("a drag across resources, the other cases", () => {
  it("never lists a resource twice when the event is already planned on the one it drops on: fails on a duplicate id", async () => {
    const seen = route(shared);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "shared"),
      at("room-a", 14 * 60 + 10),
      at("room-b", 14 * 60 + 10),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: { resourceIds: ["room-b"] },
      previous: { resourceIds: ["room-a", "room-b"] },
    });
  });

  it("posts a move on a drop in another resource at the same time: fails on a drag that sends nothing when only the resource changes", async () => {
    const seen = route(onA);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "e1"),
      at("room-a", 9 * 60 + 10),
      at("room-b", 9 * 60 + 10),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: { resourceIds: ["room-b"] },
    });
  });

  it("leaves resourceIds out of a move inside one resource: fails on a patch that resends the resources", async () => {
    const seen = route(onA);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "e1"),
      at("room-a", 9 * 60 + 10),
      at("room-a", 11 * 60 + 10),
    );
    const { patch, previous } = onlyChange(seen.lastPost);
    expect(patch).not.toHaveProperty("resourceIds");
    expect(previous).not.toHaveProperty("resourceIds");
  });

  it("draws the event in the resource it was dropped on before the route answers: fails on a chip that waits for the answer", async () => {
    const held = Promise.withResolvers<Record<string, never>>();
    const seen = route(onA);
    seen.willAnswer(held.promise);
    const { el, settle } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "e1"),
      at("room-a", 9 * 60 + 10),
      at("room-c", 9 * 60 + 10),
    );
    expect(chipsIn(el, "room-a")).toEqual([]);
    expect(chipsIn(el, "room-c")).toEqual(["e1"]);
    held.resolve({});
    await settle();
    expect(chipsIn(el, "room-c")).toEqual(["e1"]);
  });

  it("posts the inverse move on Undo, resources included: fails on an Undo that leaves the event on the new resource", async () => {
    const seen = route(onA);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "e1"),
      at("room-a", 9 * 60 + 10),
      at("room-c", 9 * 60 + 10),
    );
    await pressToast(
      toastOffering("dms.block_save.undo"),
      "dms.block_save.undo",
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      patch: { resourceIds: ["room-a"] },
      previous: { resourceIds: ["room-c"] },
    });
  });

  it("moves the day and the resource together over a range of days: fails on a drop that changes the day only", async () => {
    const seen = route(onA);
    const { el } = await mountCalendar(seen, {
      ...OPTIONS,
      views: [{ type: "resources", days: 2 }],
      resources: { items: ROOMS.slice(0, 2) },
    });
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "e1"),
      gridPoint(4, 0, 9 * 60 + 10),
      gridPoint(4, 3, 9 * 60 + 10),
    );
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: {
        start: "2026-10-27T09:00:00+01:00",
        resourceIds: ["room-b"],
      },
    });
  });
});

describe("a resource that is not editable", () => {
  it("refuses a drop on it: nothing is posted and the event stays where it was; fails on a drop that posts the move", async () => {
    const seen = route(onA);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "room-a", "e1"),
      at("room-a", 9 * 60 + 10),
      at("vault", 11 * 60 + 10),
    );
    expect(seen.posts).toHaveLength(0);
    expect(chipsIn(el, "room-a")).toEqual(["e1"]);
    expect(chipsIn(el, "vault")).toEqual([]);
  });

  it("makes the events planned on it read-only: fails on an event of a locked resource that can be dragged", async () => {
    const seen = route(sealed);
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await dragThrough(
      chip(el, "vault", "sealed"),
      at("vault", 16 * 60 + 10),
      at("room-a", 16 * 60 + 10),
    );
    expect(seen.posts).toHaveLength(0);
    expect(chipsIn(el, "vault")).toEqual(["sealed"]);
  });

  it("refuses to create on it: fails on a click that opens the form of a new event", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      at("vault", 10 * 60 + 10),
    );
    expect(el.querySelector("[data-calendar-event-form]")).toBeNull();
  });
});

describe("an event created on a resource", () => {
  it("is planned on that resource alone: fails on a create that sends no resourceIds or all of them", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, OPTIONS);
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      at("room-b", 10 * 60 + 10),
    );
    await typeInto(one(el, "[data-form-field=title] input"), "Interview");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "create",
      patch: { title: "Interview", resourceIds: ["room-b"] },
    });
  });

  it("is planned on it when the form has no resource field either: fails on a create that reads the resource from the form only", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, {
      ...OPTIONS,
      editing: {
        ...OPTIONS.editing,
        fields: [{ id: "title" }, { id: "start" }, { id: "end" }],
      },
    });
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      at("room-c", 10 * 60 + 10),
    );
    await typeInto(one(el, "[data-form-field=title] input"), "Interview");
    await submitForm(el);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      patch: { resourceIds: ["room-c"] },
    });
  });

  it("opens the form with that resource picked: fails on a form that opens with none", async () => {
    const { el } = await mountCalendar(route(), OPTIONS);
    stubGridGeometry(el);
    await clickAt(
      one(el, "[data-calendar-grid-body]"),
      at("room-b", 10 * 60 + 10),
    );
    expect(
      one(el, "[data-form-field=resourceIds] [data-option=room-b]").ariaPressed,
    ).toBe("true");
  });

  it("is made by dragging over an empty range with create.trigger drag, in the resource it began in: fails on a range created without its resource", async () => {
    const seen = route();
    const { el } = await mountCalendar(seen, {
      ...OPTIONS,
      editing: { ...OPTIONS.editing, create: { trigger: "drag" } },
    });
    stubGridGeometry(el);
    await dragThrough(
      one(el, "[data-calendar-grid-body]"),
      at("room-b", 10 * 60 + 5),
      at("room-b", 12 * 60 + 5),
    );
    expect(
      one(el, "[data-form-field=resourceIds] [data-option=room-b]").ariaPressed,
    ).toBe("true");
    expect(
      one(el, "[data-form-field=resourceIds] [data-option=room-a]").ariaPressed,
    ).toBe("false");
  });
});
