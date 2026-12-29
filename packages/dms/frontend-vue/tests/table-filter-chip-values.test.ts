// @vitest-environment jsdom
/**
 * A filter chip writes its value as the cells of its column do, through the
 * formatters the DMS registers.
 *
 * @packageDocumentation
 */
import { h, ref } from "vue";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import * as formatterUtils from "../layers/dms-core/app/utils/formatter";
import { parse } from "../layers/dms-core/app/utils/stringTypeParser";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";
import * as typeChecks from "../layers/dms-core/app/utils/type-check";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";
import { formatFilterValue } from "../layers/dms-ui/app/entries/composables/table/utils/formatFilterValue";

const dataTypes = new Map<string, DataType>();

const chip = (
  type: { id: string; options?: Record<string, string | boolean> },
  mode: string,
  value: TableFilter["value"],
) =>
  formatFilterValue(
    { accessorKey: "field", mode, value },
    [
      {
        value: "field",
        label: "Field",
        type: { id: type.id, inputComponent: { options: type.options } },
      },
    ],
    (id) => dataTypes.get(id),
    "en-GB",
  );

beforeAll(async () => {
  for (const [name, value] of Object.entries({
    ...formatterUtils,
    ...typeChecks,
    h,
    parse,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { t: (key: string) => key, locale: ref("en-GB") },
  }));
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      dataTypes.set(dataType.id, dataType),
  }));
  const { registerDefaultDataTypes } =
    await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
  registerDefaultDataTypes();
});

afterEach(() => setRegionalPreferencesSource(() => ({})));
afterAll(() => vi.unstubAllGlobals());

it("names the day picked in a date filter to a reader west of UTC (fails when the day is read as midnight UTC in the reader's zone)", () => {
  setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
  for (const mode of ["is", "is_not", "less_than", "greater_than"])
    expect(chip({ id: "date" }, mode, "2026-10-15")).toBe("15 October 2026");
  expect(chip({ id: "date" }, "is_between", ["2026-10-15", "2026-10-20"])).toBe(
    "15 October 2026 - 20 October 2026",
  );
});

it("names both ends of the range a filter holds, and each of several days (fails when the value is read as one date)", () => {
  setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
  const range = { id: "date", options: { range: true } };
  const written = "15 October 2026 - 20 October 2026";
  const picked = { start: "2026-10-15", end: "2026-10-20" };
  expect(chip(range, "is", picked)).toBe(written);
  expect(chip(range, "is", "2026-10-15,2026-10-20")).toBe(written);
  expect(chip(range, "is_between", picked)).toBe(written);
  const several = { id: "date", options: { multiple: true } };
  expect(chip(several, "is", ["2026-10-15", "2026-10-20"])).toBe(
    "15 October 2026, 20 October 2026",
  );
});

it("keeps an instant of a date filter in the reader's zone (fails when every date is written in UTC)", () => {
  setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
  expect(chip({ id: "date" }, "less_than", "2026-10-15T02:00:00.000Z")).toBe(
    "14 October 2026",
  );
});

it("writes an amount declared as text as its column does (fails when the text reaches the formatter as it is)", () => {
  expect(
    chip({ id: "price", options: { currency: "EUR" } }, "is", "100000"),
  ).toBe("€1,000.00");
});

it("writes a filter on 0 or false as its column does (fails when a falsy value counts as absent)", () => {
  expect(chip({ id: "price", options: { currency: "EUR" } }, "is", 0)).toBe(
    "€0.00",
  );
  expect(chip({ id: "percentage" }, "greater_than", 0)).toBe("0%");
  expect(chip({ id: "boolean" }, "is", false)).toBe(
    "dms.table.filter.boolean.unchecked",
  );
});

it("names the state a status filter picks (fails when the chip reads true or false, or the text false as on)", () => {
  const status = {
    id: "status",
    options: { onlineLabel: "Active", offlineLabel: "Paused" },
  };
  expect(chip(status, "is", true)).toBe("Active");
  expect(chip(status, "is", false)).toBe("Paused");
  expect(chip(status, "is_not", "false")).toBe("Paused");
});
