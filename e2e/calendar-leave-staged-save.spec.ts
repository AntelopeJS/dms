import { expect, test } from "@antelopejs/dms/e2e";

const LEAVE_PAGE = "/calendar/calendar-leave";
const LEAVE_API = "/api/playground/calendar/leave";
const LEAVE_ZONE = "Europe/Brussels";
const DRAG_STEPS = 12;

interface LeaveRow {
  title: string;
  start: string;
  end?: string;
}

function isLeaveList(body: unknown): body is { events: LeaveRow[] } {
  return (
    typeof body === "object" &&
    body !== null &&
    "events" in body &&
    Array.isArray(body.events)
  );
}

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
      const answer = await dms.api("read Tom's leave of the year", {
        method: "GET",
        path: `${LEAVE_API}/events?from=${year}-01-01&to=${year}-12-31`,
      });
      if (!isLeaveList(answer.body)) throw new Error("no leave list answered");
      return answer.body.events
        .filter((event) => event.title === "Tom" && event.start < `${year}-07`)
        .map((event) => [event.start, event.end]);
    };

    const reset = await dms.api("reset the leave planner", {
      method: "POST",
      path: `${LEAVE_API}/reset`,
    });
    expect(reset.status).toBe(200);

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

    await adminPage.mouse.move(
      grabbed.x + grabbed.width / 2,
      grabbed.y + grabbed.height / 2,
    );
    await adminPage.mouse.down();
    await adminPage.mouse.move(
      dropped.x + dropped.width / 2,
      dropped.y + dropped.height / 2,
      { steps: DRAG_STEPS },
    );
    await adminPage.mouse.up();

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
