import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, currentWeek, zonedInstant } from "../time";
import { refuseMeeting } from "./api";

const TUESDAY = addDays(currentWeek(), 1);

const refusedField = (start: string, endDay: string, end: string) =>
  refuseMeeting({
    id: "new",
    title: "Late",
    start: zonedInstant(TUESDAY, start),
    end: zonedInstant(endDay, end),
  })?.field;

/** Resolves when the case has run. */
export const settled =
  test("a meeting ends by 21:00 on the day it starts; fails on a check that lets one end at midnight, that day or days later", () => {
    assert.equal(refusedField("20:00", TUESDAY, "21:00"), undefined);
    assert.equal(refusedField("20:00", TUESDAY, "21:30"), "end");
    assert.equal(refusedField("20:00", addDays(TUESDAY, 1), "00:00"), "end");
    assert.equal(refusedField("10:00", addDays(TUESDAY, 3), "00:00"), "end");
  });
