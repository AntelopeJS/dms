import { describe, expect, it } from "vitest";
import { groupVersionsByDay } from "../layers/dms-ui/app/entries/utils/mockupVersionDays";
import { defined } from "./helpers/defined";

const NOW = new Date(2026, 11, 4, 12, 0);
const LABELS = { today: "Today", yesterday: "Yesterday" };

const version = (seq: number, at: string) => ({ seq, at });
const local = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).toISOString();

describe("mockup version days", () => {
  it("names today, yesterday, then the weekday and date, and keeps the order inside a day (fails when entries of one day are split or the headings are not told apart)", () => {
    const days = groupVersionsByDay(
      [
        version(5, local(2026, 11, 4, 17, 19)),
        version(4, local(2026, 11, 4, 8, 5)),
        version(3, local(2026, 11, 3, 23, 50)),
        version(2, local(2026, 10, 29, 19, 9)),
        version(1, local(2026, 10, 29, 7, 1)),
      ],
      "en-GB",
      LABELS,
      NOW,
    );

    expect(days.map((day) => day.title)).toEqual([
      "Today",
      "Yesterday",
      "Sunday 29 November",
    ]);
    expect(days.map((day) => day.versions.map((entry) => entry.seq))).toEqual([
      [5, 4],
      [3],
      [2, 1],
    ]);
  });

  it("cuts days at the reader's midnight, not at 24 hours (fails when a version just after midnight joins the evening before)", () => {
    const days = groupVersionsByDay(
      [
        version(2, local(2026, 11, 4, 0, 5)),
        version(1, local(2026, 11, 3, 23, 55)),
      ],
      "en-GB",
      LABELS,
      NOW,
    );

    expect(days.map((day) => day.title)).toEqual(["Today", "Yesterday"]);
  });

  it("puts a version whose time does not read with the day before it, rather than failing the list", () => {
    const days = groupVersionsByDay(
      [version(2, local(2026, 11, 4, 9, 0)), version(1, "not a date")],
      "en-GB",
      LABELS,
      NOW,
    );

    expect(days).toHaveLength(1);
    expect(defined(days[0]).versions.map((entry) => entry.seq)).toEqual([2, 1]);
  });
});
