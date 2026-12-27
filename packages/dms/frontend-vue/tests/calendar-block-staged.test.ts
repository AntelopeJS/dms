// @vitest-environment jsdom
import { createApp, defineComponent, h } from "vue";
import { describe, expect, it } from "vitest";
import { CATEGORIES, CRITIQUE, SPRINT, STANDUP } from "./fixtures/calendarData";
import { CalendarRoute, onlyChange } from "./fixtures/calendarRoute";
import {
  all,
  buttonLabelled,
  chipsOf,
  clickAt,
  dragThrough,
  mountCalendar,
  one,
  onePress,
  pressToast,
  settle,
  stubGridGeometry,
  toastOffering,
  typeInto,
  useCalendarHarness,
  weekPoint,
  submitForm,
  type MountedCalendar,
} from "./fixtures/calendarHarness";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
import type { CalendarEvent } from "../layers/dms-ui/app/types/calendar.generated";
import { hasUnsavedChanges } from "../layers/dms-ui/app/entries/composables/unsaved-changes/registry";

useCalendarHarness();

const route = (...events: Array<typeof SPRINT>) =>
  new CalendarRoute({ events, categories: CATEGORIES });

const STAGED = {
  views: ["week" as const],
  saving: { mode: "staged" as const },
  editing: { details: { container: "popover" as const } },
};

const REVIEWED = {
  ...STAGED,
  saving: { ...STAGED.saving, review: true },
};

const SPRINT_ORIGINAL = {
  start: "2026-10-26T09:00:00+01:00",
  end: "2026-10-26T10:00:00+01:00",
  allDay: false,
};
const SPRINT_MOVED = {
  start: "2026-10-27T11:00:00+01:00",
  end: "2026-10-27T12:00:00+01:00",
  allDay: false,
};
const CRITIQUE_MOVED = {
  start: "2026-10-29T16:00:00+01:00",
  end: "2026-10-29T17:00:00+01:00",
  allDay: false,
};

async function dragSprint(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await dragThrough(
    one(el, "[data-calendar-occurrence=e1]"),
    weekPoint(0, 9 * 60 + 10),
    weekPoint(1, 11 * 60 + 10),
  );
}

async function renameSprint(el: HTMLElement): Promise<void> {
  await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
  await clickAt(one(el, "[data-calendar-details-edit]"), { x: 0, y: 0 });
  await typeInto(one(el, "[data-form-field=title] input"), "Sprint kick-off");
  await submitForm(el);
}

async function dragCritique(el: HTMLElement): Promise<void> {
  stubGridGeometry(el);
  await dragThrough(
    one(el, "[data-calendar-occurrence=e2]"),
    weekPoint(1, 14 * 60 + 10),
    weekPoint(3, 16 * 60 + 10),
  );
}

const STANDUP_CHIP = "[data-calendar-occurrence^=standup]";

const stagedSeries = (edit: "occurrence" | "series") => ({
  ...STAGED,
  recurrence: { edit },
});

async function dragChip(
  el: HTMLElement,
  chip: string,
  from: [day: number, minutes: number],
  to: [day: number, minutes: number],
): Promise<void> {
  stubGridGeometry(el);
  await dragThrough(one(el, chip), weekPoint(...from), weekPoint(...to));
}

const countText = (count: number) =>
  `dms.block_save.edits_count {"count":${count}}`;
const saveLabel = (count: number) =>
  `dms.block_save.save_label {"count":${count}}`;

const saveBarShown = (el: HTMLElement) => {
  const bar = el.querySelector("[class*='--dms-save-bar-h']");
  return bar !== null && !bar.hasAttribute("inert");
};

async function saveWith(
  mounted: MountedCalendar,
  count: number,
): Promise<void> {
  buttonLabelled(mounted.el, saveLabel(count)).click();
  await mounted.settle();
}

/** The review dialog's body drawn on its own, as the dialog draws it. */
function reviewText(mounted: MountedCalendar): string {
  const dialog = mounted.overlay.confirms[0];
  const body = dialog?.body;
  if (!body) throw new Error("The review opened no dialog with a body.");
  const listing = document.createElement("div");
  const app = createApp(defineComponent({ render: () => h("div", [body()]) }));
  app.mount(listing);
  const text = listing.textContent;
  app.unmount();
  return text;
}

describe("a staged calendar", () => {
  it("posts nothing for a drag, draws the event as not saved yet and counts one edit; fails on a block that posts at once, or draws a kept edit as saved", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, STAGED);
    expect(saveBarShown(el)).toBe(false);
    await dragSprint(el);
    expect(seen.posts).toHaveLength(0);
    const chip = one(el, "[data-calendar-occurrence=e1]");
    expect(chip.dataset.state).toBe("staged");
    expect(chip.getAttribute("aria-label")).toContain(
      "dms.calendar.a11y.state_staged",
    );
    expect(chip.textContent).toContain("11:00");
    expect(saveBarShown(el)).toBe(true);
    expect(el.textContent).toContain(countText(1));
  });

  it("posts the two events that were moved in one request on Save; fails on a Save that posts one request per change or leaves a change out", async () => {
    const seen = route(SPRINT, CRITIQUE);
    const mounted = await mountCalendar(seen, STAGED);
    await dragSprint(mounted.el);
    await dragCritique(mounted.el);
    expect(seen.posts).toHaveLength(0);
    expect(mounted.el.textContent).toContain(countText(2));
    await saveWith(mounted, 2);
    expect(seen.posts).toHaveLength(1);
    expect(seen.lastPost.changes).toMatchObject([
      { kind: "move", id: "e1", patch: SPRINT_MOVED },
      { kind: "move", id: "e2", patch: CRITIQUE_MOVED },
    ]);
    expect(seen.lastPost).toMatchObject({ from: "2026-10-26", view: "week" });
    expect(saveBarShown(mounted.el)).toBe(false);
  });

  it("lists the change with when it was and when it will be before it posts anything, and posts it once the dialog is confirmed; fails on a review that lists titles alone, or posts before the confirmation", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, REVIEWED);
    await dragSprint(mounted.el);
    await saveWith(mounted, 1);
    expect(mounted.overlay.confirms).toHaveLength(1);
    expect(seen.posts).toHaveLength(0);
    const text = reviewText(mounted);
    expect(text).toContain("Sprint planning");
    expect(text).toContain(
      'dms.calendar.a11y.timed {"day":"Monday, 26 October 2026","start":"09:00","end":"10:00"}',
    );
    expect(text).toContain(
      'dms.calendar.a11y.timed {"day":"Tuesday, 27 October 2026","start":"11:00","end":"12:00"}',
    );
    await mounted.overlay.confirms[0]?.onConfirm?.({});
    await mounted.settle();
    expect(onlyChange(seen.lastPost)).toMatchObject({
      id: "e1",
      patch: SPRINT_MOVED,
    });
  });

  it("names the new title of a renamed event and gives its unchanged time once; fails on a line that keeps the old title or shows the same time struck through", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, REVIEWED);
    await renameSprint(mounted.el);
    await saveWith(mounted, 1);
    const text = reviewText(mounted);
    expect(text).toContain("Sprint kick-off");
    expect(text).not.toContain("Sprint planning");
    expect(text.split("dms.calendar.a11y.timed")).toHaveLength(2);
  });

  it("puts the event back and posts nothing on Discard all; fails on a Discard that leaves the edit drawn or posts it", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    await dragSprint(mounted.el);
    buttonLabelled(mounted.el, "dms.block_save.discard_all").click();
    await mounted.settle();
    const chip = one(mounted.el, "[data-calendar-occurrence=e1]");
    expect(chip.dataset.state).toBeUndefined();
    expect(chip.textContent).toContain("09:00");
    expect(saveBarShown(mounted.el)).toBe(false);
    expect(seen.posts).toHaveLength(0);
  });

  it("offers Undo after the save and posts the inverse move when it is pressed; fails on an Undo that posts the move again or posts nothing", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    await dragSprint(mounted.el);
    await saveWith(mounted, 1);
    const saved = toastOffering("dms.block_save.undo");
    expect(saved.title).toBe('dms.block_save.saved_toast {"count":1}');
    await pressToast(saved, "dms.block_save.undo");
    expect(seen.posts).toHaveLength(2);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "move",
      id: "e1",
      patch: SPRINT_ORIGINAL,
      previous: SPRINT_MOVED,
    });
  });

  it("saves on Ctrl+S; fails on a block that binds no such key or saves while nothing is kept", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    const press = () =>
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "s",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    press();
    await mounted.settle();
    expect(seen.posts).toHaveLength(0);
    await dragSprint(mounted.el);
    expect(seen.posts).toHaveLength(0);
    press();
    await mounted.settle();
    expect(seen.posts).toHaveLength(1);
    expect(onlyChange(seen.lastPost)).toMatchObject({ id: "e1" });
  });
});

describe("what a staged calendar relies on of the save core", () => {
  it("closes the details form for a kept change and posts nothing; fails on a form that waits for a write that never comes", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    await renameSprint(mounted.el);
    expect(mounted.el.querySelector("[data-calendar-event-form]")).toBeNull();
    expect(seen.posts).toHaveLength(0);
    expect(chipsOf(mounted.el, "Sprint kick-off")).toHaveLength(1);
    expect(mounted.el.textContent).toContain(countText(1));
  });

  it("keeps a delete until Save, the event gone from the grid meanwhile; fails on a delete that posts at once or leaves the event drawn", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    one(mounted.el, "[data-calendar-occurrence=e1]").focus();
    onePress("Delete");
    await mounted.settle();
    expect(seen.posts).toHaveLength(0);
    expect(chipsOf(mounted.el, "Sprint planning")).toHaveLength(0);
    await saveWith(mounted, 1);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "delete",
      id: "e1",
    });
  });

  it("deletes the day of the series when its occurrence was moved and not saved; fails on a delete of the made-up id of the drawn event", async () => {
    const seen = route(STANDUP);
    const mounted = await mountCalendar(seen, stagedSeries("occurrence"));
    await dragChip(mounted.el, STANDUP_CHIP, [0, 545], [1, 665]);
    one(mounted.el, STANDUP_CHIP).focus();
    onePress("Delete");
    await mounted.settle();
    await saveWith(mounted, 1);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "delete",
      id: "standup",
      occurrence: "2026-10-26",
      scope: "occurrence",
    });
    expect(all(mounted.el, STANDUP_CHIP)).toHaveLength(0);
  });

  it("holds the page while an edit is kept and lets it go once saved; fails on a block that registers no leave guard, or keeps it after the save", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    expect(hasUnsavedChanges()).toBe(false);
    await dragSprint(mounted.el);
    expect(hasUnsavedChanges()).toBe(true);
    await saveWith(mounted, 1);
    await settle();
    expect(hasUnsavedChanges()).toBe(false);
  });

  it("drops a move that puts the event back where it was; fails on an edit that stays counted after the drag is undone by hand", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    await dragSprint(mounted.el);
    stubGridGeometry(mounted.el);
    await dragThrough(
      one(mounted.el, "[data-calendar-occurrence=e1]"),
      weekPoint(1, 11 * 60 + 10),
      weekPoint(0, 9 * 60 + 10),
    );
    expect(seen.posts).toHaveLength(0);
    expect(saveBarShown(mounted.el)).toBe(false);
    expect(
      one(mounted.el, "[data-calendar-occurrence=e1]").dataset.state,
    ).toBeUndefined();
  });

  it.each([
    {
      name: "an event written in UTC",
      event: {
        ...SPRINT,
        start: "2026-10-26T08:00:00Z",
        end: "2026-10-26T09:00:00Z",
      },
    },
    { name: "an event with no end", event: { ...SPRINT, end: undefined } },
    { name: "a series", event: STANDUP },
  ])(
    "drops a move that puts $name back where it was; fails on times compared as they are written",
    async ({ event }) => {
      const { el } = await mountCalendar(route(event), stagedSeries("series"));
      const chip = `[data-calendar-occurrence^=${event.id}]`;
      await dragChip(el, chip, [0, 545], [1, 665]);
      expect(saveBarShown(el)).toBe(true);
      await dragChip(el, chip, [1, 665], [0, 545]);
      expect(saveBarShown(el)).toBe(false);
    },
  );
});

describe("the details of an event a staged calendar keeps", () => {
  async function expectOpenAfterRefresh(
    { el, settle: settled }: MountedCalendar,
    seen: CalendarRoute,
    title: string,
  ): Promise<void> {
    const [chip] = chipsOf(el, title);
    if (!chip) throw new Error(`No event is titled ${title}.`);
    await clickAt(chip, { x: 0, y: 0 });
    expect(all(el, "[data-calendar-details]")).toHaveLength(1);
    const reads = seen.reads.length;
    await refreshPageBlocks();
    await settled();
    expect(seen.reads.length).toBeGreaterThan(reads);
    expect(chipsOf(el, title)).toHaveLength(1);
    expect(all(el, "[data-calendar-details]")).toHaveLength(1);
  }

  it("stay open over a refresh for an event not saved yet (fails when only the events the route answered count as there)", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, STAGED);
    stubGridGeometry(mounted.el);
    await clickAt(
      one(mounted.el, "[data-calendar-grid-body]"),
      weekPoint(1, 15 * 60),
    );
    await typeInto(one(mounted.el, "[data-form-field=title] input"), "Kickoff");
    await submitForm(mounted.el);
    await expectOpenAfterRefresh(mounted, seen, "Kickoff");
  });

  it("stay open over a refresh for a moved day of a series (fails when only the events the route answered count as there)", async () => {
    const seen = route(STANDUP);
    const mounted = await mountCalendar(seen, {
      ...STAGED,
      recurrence: { edit: "occurrence" },
    });
    stubGridGeometry(mounted.el);
    await dragThrough(
      one(mounted.el, "[data-calendar-occurrence^=standup]"),
      weekPoint(0, 9 * 60 + 5),
      weekPoint(1, 11 * 60 + 5),
    );
    await expectOpenAfterRefresh(mounted, seen, "Standup");
  });

  it("close once a refresh no longer holds a stored event (fails when the details of a gone event stay open)", async () => {
    const seen = route(SPRINT);
    const { el, settle: settled } = await mountCalendar(seen, STAGED);
    await clickAt(one(el, "[data-calendar-occurrence=e1]"), { x: 0, y: 0 });
    seen.data = { events: [], categories: CATEGORIES };
    await refreshPageBlocks();
    await settled();
    expect(all(el, "[data-calendar-details]")).toHaveLength(0);
  });
});

const ALL_DAY_ROW_Y = -20;

/** Lays the all-day row over the hours of the week, from 40 pixels above the grid to its top. */
function stubAllDayRow(el: HTMLElement): void {
  stubGridGeometry(el);
  one(el, "[data-calendar-all-day]").getBoundingClientRect = () =>
    new DOMRect(0, -40, 1056, 39);
}

const allDayPoint = (day: number) => ({
  x: weekPoint(day, 0).x,
  y: ALL_DAY_ROW_Y,
});

describe("two moves of a series kept before one save", () => {
  it("adds up two moves of a daily series made on the same day; fails on a second move that replaces the first", async () => {
    const seen = route({
      id: "round",
      title: "Round",
      start: "2026-10-19T09:00:00+02:00",
      end: "2026-10-19T10:00:00+02:00",
      recurrence: { frequency: "daily" },
    });
    const mounted = await mountCalendar(seen, stagedSeries("series"));
    const chip = "[data-calendar-occurrence='round@2026-10-27']";
    await dragChip(mounted.el, chip, [1, 545], [2, 545]);
    await dragChip(mounted.el, chip, [1, 545], [2, 545]);
    await saveWith(mounted, 1);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      occurrence: "2026-10-27",
      patch: {
        start: "2026-10-29T09:00:00+01:00",
        end: "2026-10-29T10:00:00+01:00",
      },
      previous: { start: "2026-10-27T09:00:00+01:00" },
    });
  });

  const ON_CALL: CalendarEvent = {
    ...STANDUP,
    title: "On call",
    start: "2026-10-26",
    end: "2026-10-26",
    allDay: true,
  };
  it.each([
    {
      name: "an all-day one dropped on the hours",
      event: ON_CALL,
      points: [allDayPoint(0), allDayPoint(1), weekPoint(1, 600)],
      patch: {
        start: "2026-10-27T10:00:00+01:00",
        end: "2026-10-27T11:00:00+01:00",
        allDay: false,
      },
    },
    {
      name: "a timed one dropped in the all-day row",
      event: STANDUP,
      points: [weekPoint(0, 545), weekPoint(1, 665), allDayPoint(2)],
      patch: { start: "2026-10-28", end: "2026-10-28", allDay: true },
    },
  ])(
    "gives the series the times of the second move, $name; fails on a patch that keeps the kind of times of the first",
    async ({ event, points: [from, first, second], patch }) => {
      if (!from || !first || !second) throw new Error("A move lacks a point.");
      const seen = route(event);
      const mounted = await mountCalendar(seen, stagedSeries("series"));
      stubAllDayRow(mounted.el);
      await dragThrough(one(mounted.el, STANDUP_CHIP), from, first);
      stubAllDayRow(mounted.el);
      await dragThrough(one(mounted.el, STANDUP_CHIP), first, second);
      await saveWith(mounted, 1);
      expect(onlyChange(seen.lastPost).patch).toEqual(patch);
    },
  );
});

describe("a calendar that saves at once", () => {
  it("posts the drag at once, with no save bar; fails on a default that keeps the change", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, { views: ["week"] });
    await dragSprint(el);
    expect(seen.posts).toHaveLength(1);
    expect(onlyChange(seen.lastPost)).toMatchObject({
      id: "e1",
      patch: SPRINT_MOVED,
    });
    expect(saveBarShown(el)).toBe(false);
    expect(
      one(el, "[data-calendar-occurrence=e1]").dataset.state,
    ).toBeUndefined();
  });

  it("leaves Ctrl+S to the page; fails on a calendar that takes the key while it has nothing to save", async () => {
    const seen = route(SPRINT);
    const mounted = await mountCalendar(seen, { views: ["week"] });
    const key = new KeyboardEvent("keydown", {
      key: "s",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(key);
    await mounted.settle();
    expect(key.defaultPrevented).toBe(false);
  });

  it("keeps nothing when the calendar has no save route, even with saving.mode staged; fails on a bar over a calendar that cannot save", async () => {
    const seen = route(SPRINT);
    const { el } = await mountCalendar(seen, {
      ...STAGED,
      source: { saveUrl: undefined },
    });
    expect(saveBarShown(el)).toBe(false);
    expect(all(el, "[data-calendar-occurrence]")).toHaveLength(1);
  });
});
