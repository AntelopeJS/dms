import { expect, test } from "@antelopejs/dms/e2e";

const PLANNING_PAGE = "/calendar/calendar-planning";
const PLANNING_API = "/api/playground/calendar/planning";
const DRAG_STEPS = 12;
const GRAB_OFFSET_PX = 10;

interface TaskRow {
  id: string;
  resourceIds?: string[];
  start: string;
}

function isTaskList(body: unknown): body is { events: TaskRow[] } {
  return (
    typeof body === "object" &&
    body !== null &&
    "events" in body &&
    Array.isArray(body.events)
  );
}

test(
  "a task dragged to another person's row on the schedule timeline is saved on that person at the same slots; fails when only the chip moves, the person stays, or the time shifts",
  { tag: "@smoke" },
  async ({ adminPage, dms }) => {
    const reset = await dms.api("reset the schedule", {
      method: "POST",
      path: `${PLANNING_API}/reset`,
    });
    expect(reset.status).toBe(200);

    await adminPage.goto(PLANNING_PAGE);
    const timeline = adminPage.locator("[data-calendar-timeline]");
    const carre = timeline.locator("[data-calendar-resource=carre]");
    const gobbe = timeline.locator("[data-calendar-resource=gobbe]");
    const petersIn = (row: typeof carre) =>
      row.getByRole("button", { name: /^Peters, / });
    await expect(petersIn(carre)).toBeVisible();
    await expect(petersIn(gobbe)).toHaveCount(0);

    const before = await dms.api("read the schedule", {
      method: "GET",
      path: `${PLANNING_API}/events?from=2000-01-01&to=2100-12-31`,
    });
    if (!isTaskList(before.body)) throw new Error("no task list answered");
    const start = before.body.events.find((task) => task.id === "pl-2")?.start;
    expect(start).toBeTruthy();

    const chip = await petersIn(carre).boundingBox();
    const target = await gobbe.getByRole("gridcell").boundingBox();
    if (!chip || !target) throw new Error("the timeline is not drawn");

    await adminPage.mouse.move(
      chip.x + GRAB_OFFSET_PX,
      chip.y + chip.height / 2,
    );
    await adminPage.mouse.down();
    await adminPage.mouse.move(
      chip.x + GRAB_OFFSET_PX,
      target.y + target.height / 2,
      { steps: DRAG_STEPS },
    );
    await adminPage.mouse.up();

    await expect(
      adminPage.getByText("1 change saved", { exact: true }),
    ).toBeVisible();
    await expect(petersIn(carre)).toHaveCount(0);

    await adminPage.reload();
    await expect(petersIn(gobbe)).toBeVisible();
    await expect(petersIn(carre)).toHaveCount(0);

    const after = await dms.api("read the schedule again", {
      method: "GET",
      path: `${PLANNING_API}/events?from=2000-01-01&to=2100-12-31`,
    });
    if (!isTaskList(after.body)) throw new Error("no task list answered");
    const moved = after.body.events.find((task) => task.id === "pl-2");
    expect([moved?.resourceIds, moved?.start]).toEqual([["gobbe"], start]);
  },
);
