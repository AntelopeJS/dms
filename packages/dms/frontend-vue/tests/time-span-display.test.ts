// @vitest-environment jsdom
/**
 * A `string_time` value reads as a duration in the reader's locale, wherever
 * a formatter shows it (a cell, a field's "before" note): the formatter's
 * second argument is the locale, never a separator (`7hfr30m`).
 *
 * @packageDocumentation
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { isNumber } from "../layers/dms-core/app/utils/type-check";
import { registerDefaults } from "./helpers/default-data-types";
import { defined } from "./helpers/defined";

let dataTypes = new Map<string, DataType>();

beforeAll(() => {
  dataTypes = registerDefaults({ isNumber });
});

const HOUR = 3_600_000;
const MINUTE = 60_000;

describe("string_time display", () => {
  it("writes the duration in the locale, not the locale in it", () => {
    const format = defined(dataTypes.get("string_time")?.formatter?.default);
    const text = String(format(7 * HOUR + 30 * MINUTE, "fr"));
    expect(text).not.toContain("fr");
    expect(text.replace(/\s/g, " ")).toBe("7 h 30 min");
  });

  it("rounds the duration a cell shows", () => {
    const format = defined(dataTypes.get("string_time")?.formatter?.default);
    const text = String(format(7 * HOUR + 30 * MINUTE + 15_250, "en"));
    expect(text.replace(/\s/g, " ")).toBe("7 h 30 min");
  });

  it("leaves a value that is no duration as it is", () => {
    expect(
      defined(dataTypes.get("string_time")?.formatter?.default)(
        undefined,
        "en",
      ),
    ).toBeUndefined();
  });
});
