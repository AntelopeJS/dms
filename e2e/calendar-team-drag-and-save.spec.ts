import { expect, test } from "@antelopejs/dms/e2e";
import { dragBetween, readCalendarEvents, resetCalendar } from "./calendar.js";

const TEAM_PAGE = "/calendar/calendar-team";
const TEAM_API = "/api/playground/calendar/team";
const TEAM_ZONE = "Europe/Brussels";
const GRAB_OFFSET_PX = 10;

function teamWallClock(instant: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: TEAM_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(instant));
}

test(
  "a user drags Bug triage from Wednesday 11:00 to Thursday 12:00 on the team page, which saves it with an Undo and keeps it there after a reload; fails on a drop that moves only the chip, or one that saves another day or hour",
  { tag: "@smoke" },
  async ({ adminPage, dms }) => {
    await resetCalendar(dms, TEAM_API, "reset the team calendar");

    await adminPage.goto(TEAM_PAGE);
    const week = adminPage.locator("[data-calendar-time-grid]");
    const wednesday = week.getByRole("gridcell", { name: /^Wednesday, / });
    const thursday = week.getByRole("gridcell", { name: /^Thursday, / });
    const meetingIn = (column: typeof week) =>
      column.getByRole("button", { name: /^Bug triage, / });
    await expect(meetingIn(wednesday)).toHaveAccessibleName(
      /Wednesday, .* 11:00 am to 11:30 am/,
    );

    const chip = await meetingIn(wednesday).boundingBox();
    const column = await thursday.boundingBox();
    const noon = await week
      .locator("[data-calendar-grid-body]")
      .getByText("12:00 pm", { exact: true })
      .boundingBox();
    if (!chip || !column || !noon) throw new Error("the week is not drawn");

    await dragBetween(
      adminPage,
      { x: chip.x + chip.width / 2, y: chip.y + GRAB_OFFSET_PX },
      {
        x: column.x + column.width / 2,
        y: noon.y + noon.height / 2 + GRAB_OFFSET_PX,
      },
    );

    await expect(
      adminPage.getByText("1 change saved", { exact: true }),
    ).toBeVisible();
    await expect(
      adminPage.getByRole("button", { name: "Undo", exact: true }),
    ).toBeVisible();
    await expect(meetingIn(wednesday)).toHaveCount(0);

    await adminPage.reload();
    await expect(meetingIn(thursday)).toHaveAccessibleName(
      /Thursday, .* 12:00 pm to 12:30 pm/,
    );
    await expect(meetingIn(wednesday)).toHaveCount(0);

    const thursdayKey = await thursday.getAttribute("data-calendar-day");
    expect(thursdayKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const events = await readCalendarEvents(
      dms,
      TEAM_API,
      "read the team's events of that Thursday",
      thursdayKey ?? "",
      thursdayKey ?? "",
    );
    const saved = events.filter((event) => event.title === "Bug triage");
    expect(
      saved.map((event) => [
        teamWallClock(event.start),
        event.end && teamWallClock(event.end),
      ]),
    ).toEqual([[`${thursdayKey} 12:00`, `${thursdayKey} 12:30`]]);
  },
);
