import { expect, test } from "@antelopejs/dms/e2e";
import { dragBetween, readCalendarEvents, resetCalendar } from "./calendar.js";

const LEAVE_PAGE = "/calendar/calendar-leave";
const LEAVE_API = "/api/playground/calendar/leave";
const LEAVE_ZONE = "Europe/Brussels";

function currentYear(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: LEAVE_ZONE,
    year: "numeric",
  }).format(new Date());
}

test(
  "a user drags Tom's leave to 1 June, which stays unsaved until a review lists it and Save writes it, and is still there after a reload; fails on a drop that writes at once or a review that is skipped",
  { tag: "@smoke" },
  async ({ adminPage, dms }) => {
    const year = currentYear();
    const readTom = async () => {
      const events = await readCalendarEvents(
        dms,
        LEAVE_API,
        "read Tom's leave of the year",
        `${year}-01-01`,
        `${year}-12-31`,
      );
      return events
        .filter((event) => event.title === "Tom" && event.start < `${year}-07`)
        .map((event) => [event.start, event.end]);
    };

    await resetCalendar(dms, LEAVE_API, "reset the leave planner");

    await adminPage.goto(LEAVE_PAGE);
    const dayCell = (day: string) =>
      adminPage.locator(`button[data-calendar-day="${day}"]`);
    const from = dayCell(`${year}-05-04`);
    const to = dayCell(`${year}-06-01`);
    await expect(from).toHaveAccessibleName(/Tom/);
    await from.scrollIntoViewIfNeeded();
    await to.scrollIntoViewIfNeeded();
    const grabbed = await from.boundingBox();
    const dropped = await to.boundingBox();
    if (!grabbed || !dropped) throw new Error("the year is not drawn");

    await dragBetween(
      adminPage,
      { x: grabbed.x + grabbed.width / 2, y: grabbed.y + grabbed.height / 2 },
      { x: dropped.x + dropped.width / 2, y: dropped.y + dropped.height / 2 },
    );

    await expect(to).toHaveAccessibleName(/Tom/);
    await expect(to).toHaveAttribute("data-state", "staged");
    await expect(from).not.toHaveAccessibleName(/Tom/);
    await expect(adminPage.getByRole("status")).toContainText("1 edit");
    expect(await readTom()).toEqual([[`${year}-05-04`, `${year}-05-08`]]);

    await adminPage
      .getByRole("button", { name: "Save 1 change", exact: true })
      .click();
    const review = adminPage.getByRole("dialog");
    const line = review.locator("[data-block-save-line]");
    await expect(line).toContainText("Tom");
    await expect(line.locator(".line-through")).toContainText("May");
    await expect(line.locator(".text-default")).toContainText("June");
    expect(await readTom()).toEqual([[`${year}-05-04`, `${year}-05-08`]]);

    await review
      .getByRole("button", { name: "Save 1 change", exact: true })
      .click();
    await expect(
      adminPage.getByText("1 change saved", { exact: true }),
    ).toBeVisible();

    await adminPage.reload();
    await expect(dayCell(`${year}-06-01`)).toHaveAccessibleName(/Tom/);
    await expect(dayCell(`${year}-05-04`)).not.toHaveAccessibleName(/Tom/);
    expect(await readTom()).toEqual([[`${year}-06-01`, `${year}-06-05`]]);
  },
);
