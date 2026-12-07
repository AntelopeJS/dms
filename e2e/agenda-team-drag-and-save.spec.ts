import { expect, test } from "@antelopejs/dms/e2e";

const TEAM_PAGE = "/agenda/agenda-team";
const TEAM_API = "/api/playground/agenda/team";
const TEAM_ZONE = "Europe/Brussels";
const DRAG_STEPS = 12;
/** Pixels below the chip's top edge where the mouse takes hold of it, and lets go of it below the hour line. */
const GRAB_OFFSET_PX = 10;

/** What the route answers for a meeting: the fields this journey reads. */
interface MeetingRow {
  title: string;
  start: string;
  end?: string;
}

function isMeetingList(body: unknown): body is { events: MeetingRow[] } {
  return (
    typeof body === "object" &&
    body !== null &&
    "events" in body &&
    Array.isArray(body.events)
  );
}

/** An instant as the team's wall clock: "2026-12-10 12:00". */
function teamWallClock(instant: string): string {
  const parts = new Map(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TEAM_ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(new Date(instant))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.get("year")}-${parts.get("month")}-${parts.get("day")} ${parts.get("hour")}:${parts.get("minute")}`;
}

test(
  "a user drags Bug triage from Wednesday 11:00 to Thursday 12:00 on the team page, which saves it with an Undo and keeps it there after a reload; fails on a drop that moves only the chip, or one that saves another day or hour",
  { tag: "@smoke" },
  async ({ adminPage, dms }) => {
    const reset = await dms.api("reset the team agenda", {
      method: "POST",
      path: `${TEAM_API}/reset`,
    });
    expect(reset.status).toBe(200);

    await adminPage.goto(TEAM_PAGE);
    const week = adminPage.locator("[data-agenda-time-grid]");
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
      .locator("[data-agenda-grid-body]")
      .getByText("12:00 pm", { exact: true })
      .boundingBox();
    if (!chip || !column || !noon) throw new Error("the week is not drawn");

    await adminPage.mouse.move(
      chip.x + chip.width / 2,
      chip.y + GRAB_OFFSET_PX,
    );
    await adminPage.mouse.down();
    await adminPage.mouse.move(
      column.x + column.width / 2,
      noon.y + noon.height / 2 + GRAB_OFFSET_PX,
      { steps: DRAG_STEPS },
    );
    await adminPage.mouse.up();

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

    const thursdayKey = await thursday.getAttribute("data-agenda-day");
    expect(thursdayKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const answer = await dms.api("read the team's events of that Thursday", {
      method: "GET",
      path: `${TEAM_API}/events?from=${thursdayKey}&to=${thursdayKey}`,
    });
    if (!isMeetingList(answer.body)) throw new Error("no event list answered");
    const saved = answer.body.events.filter(
      (event) => event.title === "Bug triage",
    );
    expect(
      saved.map((event) => [
        teamWallClock(event.start),
        event.end && teamWallClock(event.end),
      ]),
    ).toEqual([[`${thursdayKey} 12:00`, `${thursdayKey} 12:30`]]);
  },
);
