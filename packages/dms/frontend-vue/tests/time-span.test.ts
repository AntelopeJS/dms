import { describe, expect, it } from "vitest";
import {
  formatDuration,
  formatRelativeDistance,
  parseTimeSpan,
  readTimeSpan,
} from "../layers/dms-core/app/utils/formatter";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("time spans", () => {
  it("reads a clock duration, hours and minutes, seconds optional", () => {
    expect(readTimeSpan("01:30")).toBe(HOUR + 30 * MINUTE);
    expect(readTimeSpan("0:05")).toBe(5 * MINUTE);
    expect(readTimeSpan("26:00:30")).toBe(26 * HOUR + 30_000);
  });

  it("reads units, joined or split by spaces or the colon it writes", () => {
    expect(readTimeSpan("1h30m")).toBe(HOUR + 30 * MINUTE);
    expect(readTimeSpan("1h 30m")).toBe(HOUR + 30 * MINUTE);
    expect(readTimeSpan("1.5h")).toBe(HOUR + 30 * MINUTE);
    expect(readTimeSpan(formatDuration(HOUR + 30 * MINUTE, "en"))).toBe(
      HOUR + 30 * MINUTE,
    );
  });

  it("reads hours then bare minutes, and a lone hour", () => {
    expect(readTimeSpan("8h15")).toBe(8 * HOUR + 15 * MINUTE);
    expect(readTimeSpan("8 h 05")).toBe(8 * HOUR + 5 * MINUTE);
    expect(readTimeSpan("8:15")).toBe(8 * HOUR + 15 * MINUTE);
    expect(readTimeSpan("08:15")).toBe(8 * HOUR + 15 * MINUTE);
    expect(readTimeSpan("8h")).toBe(8 * HOUR);
  });

  it("reads what the localized display writes back", () => {
    expect(readTimeSpan("7 h 30 min")).toBe(7 * HOUR + 30 * MINUTE);
    expect(readTimeSpan("1,5h")).toBe(HOUR + 30 * MINUTE);
    expect(readTimeSpan("7h:30m")).toBe(7 * HOUR + 30 * MINUTE);
  });

  it("writes a duration as people write it, in the reader's locale", () => {
    expect(formatDuration(7 * HOUR + 30 * MINUTE, "fr")).toBe("7 h 30 min");
    expect(formatDuration(HOUR + 15_500, "fr")).toBe("1 h 15,5 s");
    expect(formatDuration(0, "en")).toBe("0 ms");
    expect(formatDuration(-90 * MINUTE, "en")).toBe("-1 h 30 min");
  });

  it("rounds only when asked, and only the exact text reads back", () => {
    const ms = 2149;
    const exact = formatDuration(ms, "en");
    const rounded = formatDuration(ms, "en", { precision: "rounded" });
    expect(exact).toBe("2.149 s");
    expect(rounded).toBe("2.1 s");
    expect(readTimeSpan(exact)).toBe(ms);
    expect(readTimeSpan(rounded)).toBe(2100);
    const long = 7 * HOUR + 30 * MINUTE + 15_250;
    expect(formatDuration(long, "fr")).toBe("7 h 30 min 15,25 s");
    expect(formatDuration(long, "fr", { precision: "rounded" })).toBe(
      "7 h 30 min",
    );
  });

  it("carries a rounded duration into the next unit (fails when it writes 1,000 ms, 60 s or 60 min)", () => {
    const rounded = (ms: number) =>
      formatDuration(ms, "en", { precision: "rounded" });
    expect([999.4, 999.5].map(rounded)).toEqual(["999 ms", "1 s"]);
    expect([59_949, 59_950].map(rounded)).toEqual(["59.9 s", "1 min"]);
    expect([HOUR - 501, HOUR - 500].map(rounded)).toEqual([
      "59 min 59 s",
      "1 h",
    ]);
  });

  it("carries a relative time into the hour (fails when it writes 60 minutes)", () => {
    const now = Date.UTC(2026, 9, 17, 12);
    const distance = (ms: number) =>
      formatRelativeDistance(now + ms, "en", { now });
    expect(distance(59.4 * MINUTE)).toBe("in 59 minutes");
    expect(distance(59.6 * MINUTE)).toBe("in 1 hour");
    expect(distance(-59.6 * MINUTE)).toBe("1 hour ago");
  });

  it("reads back exactly what it writes", () => {
    const durations = [
      0,
      1,
      999,
      1000,
      1800,
      59_999,
      61_001,
      252_345,
      HOUR,
      7 * HOUR + 30 * MINUTE + 15_250,
      1234 * HOUR + 5,
      -(2 * HOUR + 1),
    ];
    for (const locale of ["en-US", "fr-FR", "de-DE", "ar-EG", "hi-IN"]) {
      for (const ms of durations) {
        const text = formatDuration(ms, locale);
        expect(readTimeSpan(text), `${locale}: ${text}`).toBe(ms);
      }
    }
  });

  it("refuses anything else rather than reading it as nothing", () => {
    for (const text of ["abc", "01:75", "1h abc", "12", ":30", "1:2", "8h75"]) {
      expect(readTimeSpan(text), text).toBeUndefined();
    }
  });

  it("keeps parseTimeSpan's zero for what it cannot read", () => {
    expect(parseTimeSpan("abc")).toBe(0);
    expect(parseTimeSpan("01:30")).toBe(HOUR + 30 * MINUTE);
  });
});
