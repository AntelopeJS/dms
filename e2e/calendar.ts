import type { Page } from "@playwright/test";
import type { Ctx } from "@antelopejs/dms/e2e";
import { arrayOf, isString, objectOf } from "../packages/dms/e2e/json.mjs";

const DRAG_STEPS = 12;

export interface CalendarEvent {
  id?: string;
  title: string;
  start: string;
  end?: string;
  resourceIds?: string[];
  data?: { guestId?: string };
}

export interface Point {
  x: number;
  y: number;
}

const isEventData = objectOf({}, { guestId: isString });

export const isCalendarEvent = objectOf(
  { title: isString, start: isString },
  {
    id: isString,
    end: isString,
    resourceIds: arrayOf(isString),
    data: isEventData,
  },
);

export const isEventList = objectOf({ events: arrayOf(isCalendarEvent) });

export async function resetCalendar(
  dms: Pick<Ctx, "api">,
  apiPath: string,
  label: string,
): Promise<void> {
  const reset = await dms.api(label, {
    method: "POST",
    path: `${apiPath}/reset`,
  });
  if (reset.status !== 200) {
    throw new Error(`${label} answered ${reset.status}`);
  }
}

export async function readCalendarEvents(
  dms: Pick<Ctx, "api">,
  apiPath: string,
  label: string,
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const answer = await dms.api(label, {
    method: "GET",
    path: `${apiPath}/events?from=${from}&to=${to}`,
  });
  if (!isEventList(answer.body)) {
    throw new Error("no event list answered");
  }
  return answer.body.events;
}

export async function dragBetween(
  page: Pick<Page, "mouse">,
  from: Point,
  to: Point,
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: DRAG_STEPS });
  await page.mouse.up();
}
