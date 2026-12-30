import { expect, test } from "@antelopejs/dms/e2e";
import { dragBetween, readCalendarEvents, resetCalendar } from "./calendar.js";

const PLANNING_PAGE = "/calendar/calendar-planning";
const PLANNING_API = "/api/playground/calendar/planning";
const GRAB_OFFSET_PX = 10;

test(
  "a task dragged to another person's row on the schedule timeline is saved on that person at the same slots; fails when only the chip moves, the person stays, or the time shifts",
  { tag: "@smoke" },
  async ({ adminPage, dms }) => {
    await resetCalendar(dms, PLANNING_API, "reset the schedule");

    await adminPage.goto(PLANNING_PAGE);
    const timeline = adminPage.locator("[data-calendar-timeline]");
    const carre = timeline.locator("[data-calendar-resource=carre]");
    const gobbe = timeline.locator("[data-calendar-resource=gobbe]");
    const petersIn = (row: typeof carre) =>
      row.getByRole("button", { name: /^Peters, / });
    await expect(petersIn(carre)).toBeVisible();
    await expect(petersIn(gobbe)).toHaveCount(0);

    const before = await readCalendarEvents(
      dms,
      PLANNING_API,
      "read the schedule",
      "2000-01-01",
      "2100-12-31",
    );
    const start = before.find((task) => task.id === "pl-2")?.start;
    expect(start).toBeTruthy();

    const chip = await petersIn(carre).boundingBox();
    const target = await gobbe.getByRole("gridcell").boundingBox();
    if (!chip || !target) throw new Error("the timeline is not drawn");

    await dragBetween(
      adminPage,
      { x: chip.x + GRAB_OFFSET_PX, y: chip.y + chip.height / 2 },
      { x: chip.x + GRAB_OFFSET_PX, y: target.y + target.height / 2 },
    );

    await expect(
      adminPage.getByText("1 change saved", { exact: true }),
    ).toBeVisible();
    await expect(petersIn(carre)).toHaveCount(0);

    await adminPage.reload();
    await expect(petersIn(gobbe)).toBeVisible();
    await expect(petersIn(carre)).toHaveCount(0);

    const after = await readCalendarEvents(
      dms,
      PLANNING_API,
      "read the schedule again",
      "2000-01-01",
      "2100-12-31",
    );
    const moved = after.find((task) => task.id === "pl-2");
    expect([moved?.resourceIds, moved?.start]).toEqual([["gobbe"], start]);
  },
);
