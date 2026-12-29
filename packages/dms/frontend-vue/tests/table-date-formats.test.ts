// @vitest-environment jsdom
import { h, ref, render, type VNodeChild } from "vue";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import * as formatterUtils from "../layers/dms-core/app/utils/formatter";
import {
  type RegionalPreferences,
  setRegionalPreferencesSource,
} from "../layers/dms-core/app/utils/regional";
import * as typeChecks from "../layers/dms-core/app/utils/type-check";
import {
  type ColumnValueSurface,
  type RenderableColumn,
  useColumnValueRenderer,
} from "../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer";

const ROW_COUNT = 25;
const LATE_EVENING_UTC = "2026-09-30T23:30:00.000Z";
const rows = Array.from({ length: ROW_COUNT }, (_, index) => ({
  issuedAt: new Date(Date.UTC(2020 + (index % 8), index % 12, 1 + index, 23)),
}));
const dateColumn: RenderableColumn = {
  accessorKey: "issuedAt",
  type: {
    id: "date",
    compareModes: [],
    filterComponents: {},
    inputComponent: {},
  },
};
const columns: RenderableColumn[] = [
  dateColumn,
  {
    accessorKey: "issuedAt",
    display: { type: "relative_date", options: { style: "day" } },
  },
];

const dataTypes = new Map<string, DataType>();
const locale = ref("en-GB");

function draw(cell: VNodeChild): string {
  const host = document.createElement("div");
  render(h("div", [cell]), host);
  return host.textContent ?? "";
}

const PICKED_DAY = "2026-03-05T00:00:00.000Z";

function drawDay(
  value: string | string[] | { start: string; end: string },
  column: Pick<RenderableColumn, "display"> = {},
  surface?: ColumnValueSurface,
): HTMLElement {
  const host = document.createElement("div");
  const { renderColumnValue } = useColumnValueRenderer();
  const cell = renderColumnValue(
    {
      accessorKey: "dueOn",
      type: {
        id: "date",
        compareModes: [],
        filterComponents: {},
        inputComponent: { options: { dayOnly: true } },
      },
      ...column,
    },
    { dueOn: value },
    surface,
  );
  render(h("div", [cell]), host);
  return host;
}

function drawDate(value: string): string {
  const { renderColumnValue } = useColumnValueRenderer();
  return draw(renderColumnValue(dateColumn, { issuedAt: value }));
}

function recordBuiltFormats(): string[] {
  const built: string[] = [];
  vi.stubGlobal("Intl", {
    ...Object.fromEntries(
      Object.getOwnPropertyNames(Intl).map((name) => [
        name,
        Object.getOwnPropertyDescriptor(Intl, name)?.value,
      ]),
    ),
    DateTimeFormat: new Proxy(Intl.DateTimeFormat, {
      construct(target, args: [string?, Intl.DateTimeFormatOptions?]) {
        built.push(JSON.stringify(args));
        return new target(...args);
      },
    }),
  });
  return built;
}

beforeAll(async () => {
  for (const [name, value] of Object.entries({
    ...formatterUtils,
    ...typeChecks,
    h,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key, locale }));
  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { t: (key: string) => key, locale },
  }));
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      dataTypes.set(dataType.id, dataType),
    getDataType: (id: string) => dataTypes.get(id),
  }));
  const { registerDefaultDataTypes } =
    await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
  registerDefaultDataTypes();
});

afterEach(() => {
  locale.value = "en-GB";
  setRegionalPreferencesSource(() => ({}));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

it("builds each format once for the date cells of 25 rows (fails when a table builds one format per value)", () => {
  setRegionalPreferencesSource(() => ({ timeZone: "Europe/Brussels" }));
  const built = recordBuiltFormats();
  const { renderColumnValue } = useColumnValueRenderer();

  const texts = rows.flatMap((row) =>
    columns.map((column) => draw(renderColumnValue(column, row))),
  );

  expect(texts.slice(0, 4)).toEqual([
    "02 Jan 2020",
    "2 Jan 2020",
    "03 Feb 2021",
    "3 Feb 2021",
  ]);
  expect(built.length).toBeGreaterThan(0);
  expect(built).toEqual([...new Set(built)]);
});

it("writes the next date in the language, zone and date format just picked (fails when a kept format outlives the setting it was built for)", () => {
  let preferences: RegionalPreferences = { timeZone: "Europe/Brussels" };
  setRegionalPreferencesSource(() => preferences);
  expect(drawDate(LATE_EVENING_UTC)).toBe("01 Oct 2026");
  locale.value = "fr-FR";
  expect(drawDate(LATE_EVENING_UTC)).toBe("01 oct. 2026");
  preferences = { timeZone: "America/New_York" };
  expect(drawDate(LATE_EVENING_UTC)).toBe("30 sept. 2026");
  preferences = { timeZone: "America/New_York", dateFormat: "numeric" };
  expect(drawDate(LATE_EVENING_UTC)).toBe("30/09/2026");
});

it("follows the runtime's own zone for a user who chose none (fails when a format keeps the zone it was built in)", () => {
  vi.stubEnv("TZ", "Europe/Brussels");
  expect(drawDate(LATE_EVENING_UTC)).toBe("01 Oct 2026");
  vi.stubEnv("TZ", "America/New_York");
  expect(drawDate(LATE_EVENING_UTC)).toBe("30 Sept 2026");
  vi.unstubAllEnvs();
});

it.each(["Pacific/Pago_Pago", "America/New_York", "UTC", "Pacific/Kiritimati"])(
  "writes a day with no time as that day in %s (fails when it is moved to the reader's zone)",
  (timeZone) => {
    setRegionalPreferencesSource(() => ({ timeZone }));
    expect(drawDay(PICKED_DAY).textContent).toBe("05 Mar 2026");
    expect(drawDay(PICKED_DAY, {}, "detail").textContent).toBe("05 March 2026");
    expect(
      drawDay({ start: PICKED_DAY, end: "2026-03-07T00:00:00.000Z" })
        .textContent,
    ).toBe("05 Mar 2026 - 07 Mar 2026");
  },
);

it("shows a day with no time as that day in a relative date cell, its title without an hour (fails when the display drops the column's option)", () => {
  setRegionalPreferencesSource(() => ({ timeZone: "America/New_York" }));
  const cell = drawDay("2020-01-01T00:00:00.000Z", {
    display: { type: "relative_date", options: { style: "day" } },
  });
  expect(cell.textContent).toBe("1 Jan 2020");
  expect(cell.querySelector("[title]")?.getAttribute("title")).toBe(
    "1 Jan 2020",
  );
});
