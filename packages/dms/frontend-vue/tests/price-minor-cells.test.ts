// @vitest-environment jsdom
import {
  computed,
  createApp,
  createSSRApp,
  h,
  isVNode,
  ref,
  useAttrs,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type {
  DataType,
  DataTypeFormatter,
} from "../layers/dms-core/app/composables/data-types/useDataType";
import type { DataTypeConfig } from "../layers/dms-core/app/types/data-type";
import { useRegionalFormat } from "../layers/dms-core/app/composables/user/useRegionalFormat";
import {
  formatNumber,
  formatPercentage,
  formatPrice,
} from "../layers/dms-core/app/utils/formatter";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import Display from "../layers/dms-ui/app/components/form/components/DisplayValue.vue";
import { formatFilterValue } from "../layers/dms-ui/app/entries/composables/table/utils/formatFilterValue";
import { defined } from "./helpers/defined";

const NBSP = " ";
const dataTypes = new Map<string, DataType>();

type PriceOptions = {
  unit?: "minor" | "major";
  currency?: string;
  suffix?: string;
};

const priceType = (options?: PriceOptions): DataTypeConfig => ({
  id: "price",
  compareModes: [],
  filterComponents: {},
  inputComponent: options === undefined ? {} : { options },
});

beforeAll(async () => {
  vi.stubGlobal("h", h);
  vi.stubGlobal("isObject", isObject);
  vi.stubGlobal("formatNumber", formatNumber);
  vi.stubGlobal("formatPrice", formatPrice);
  vi.stubGlobal("formatPercentage", formatPercentage);
  for (const name of ["formatTimeSpan", "formatDate", "getBooleanLabel"]) {
    vi.stubGlobal(name, () => "");
  }
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useAttrs", useAttrs);
  vi.stubGlobal("useI18n", () => ({
    locale: ref("en-US"),
    t: (key: string) => key,
  }));
  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { t: (key: string) => `t($${key})`, locale: ref("en-US") },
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

afterAll(() => vi.unstubAllGlobals());

const cell = (value: number, locale: string, options?: PriceOptions) =>
  defined(defined(dataTypes.get("price")).formatter).default(
    value,
    locale,
    options,
  );

describe("a price cell", () => {
  it("reads minor units by default, as the locale writes the main unit", () => {
    expect(cell(1234, "en-US", { currency: "EUR" })).toBe("€12.34");
    expect(cell(1234, "fr-FR", { currency: "EUR" })).toBe(`12,34${NBSP}€`);
    expect(cell(1234, "en-US", {})).toBe("€12.34");
    expect(cell(1234, "en-US", undefined)).toBe("€12.34");
  });

  it("writes the decimals of the currency, not two", () => {
    expect(cell(1234, "en-US", { currency: "JPY" })).toBe("¥1,234");
    expect(cell(1234, "en-US", { currency: "KWD" })).toMatch(/1\.234$/);
  });

  it("keeps a major price exactly as before, with two decimals", () => {
    expect(cell(12.34, "en-US", { currency: "EUR", unit: "major" })).toBe(
      "€12.34",
    );
    expect(cell(1234, "en-US", { currency: "JPY", unit: "major" })).toBe(
      "¥1,234.00",
    );
    expect(cell(1234.5, "en-US", { unit: "major" })).toBe("€1,234.50");
  });

  it("never hands unit to Intl, which refuses a unit of minor", () => {
    expect(cell(1234, "en-US", { unit: "minor" })).toBe("€12.34");
    expect(cell(1234, "en-US", { unit: "minor", suffix: "/ month" })).toBe(
      `€12.34${NBSP}/ month`,
    );
  });
});

describe("the regional price formatter", () => {
  const regional = () => useRegionalFormat().formatPrice;

  it("reads minor units unless the options say major", () => {
    expect(regional()(1234)).toBe("€12.34");
    expect(regional()(1234, { currency: "JPY" })).toBe("¥1,234");
    expect(regional()(12.34, { unit: "major" })).toBe("€12.34");
  });
});

describe("a read-only price field", () => {
  function mountDisplay(value: number, options: PriceOptions) {
    const app = createApp({
      render: () =>
        h(Display, { modelValue: value, type: "price", ...options }),
    });
    const container = document.createElement("div");
    app.mount(container);
    const text = container.textContent;
    app.unmount();
    return text.trim();
  }

  it("follows the unit and the currency of its options", () => {
    expect(mountDisplay(1234, { unit: "minor", currency: "EUR" })).toBe(
      "€12.34",
    );
    expect(mountDisplay(1234, { unit: "minor", currency: "JPY" })).toBe(
      "¥1,234",
    );
    expect(mountDisplay(12.34, { unit: "major", currency: "EUR" })).toBe(
      "€12.34",
    );
  });
});

describe("a price drawn by another cell", () => {
  function drawn(node: ReturnType<DataTypeFormatter>): Promise<string> {
    return renderToString(
      createSSRApp({
        render: () => h("div", [isVNode(node) ? node : String(node)]),
      }),
    );
  }

  it("reads a display column's unit, minor when it states none", async () => {
    const { useColumnValueRenderer } =
      await import("../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer");
    const { renderValue } = useColumnValueRenderer();
    const display = (options?: PriceOptions) => ({
      accessorKey: "total",
      type: priceType({ unit: "minor", currency: "EUR" }),
      display: { type: "price", ...(options && { options }) },
    });
    expect(renderValue(display(), 1234, undefined)).toBe("€12.34");
    expect(
      renderValue(
        display({ unit: "major", currency: "EUR" }),
        12.34,
        undefined,
      ),
    ).toBe("€12.34");
    expect(
      renderValue(display({ unit: "minor", currency: "JPY" }), 1234, undefined),
    ).toBe("¥1,234");
  });

  it("keeps the column type's unit when a price display only names its currency (fails when a major column divides by 100)", async () => {
    const { useColumnValueRenderer } =
      await import("../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer");
    const { renderValue } = useColumnValueRenderer();
    const majorInDollars = {
      accessorKey: "total",
      type: priceType({ unit: "major", currency: "EUR" }),
      display: { type: "price", options: { currency: "USD" } },
    };
    expect(renderValue(majorInDollars, 12.34, undefined)).toBe("$12.34");
  });

  it("reads the unit of the column's own type in a two-line cell", async () => {
    const twoLine = defined(
      defined(dataTypes.get("two_line")).formatter,
    ).default;
    const line = (unit: "minor" | "major", value: number) =>
      twoLine(
        value,
        "en-US",
        {
          columnType: "price",
          typeOptions: { unit, currency: "EUR" },
          subField: "note",
        },
        { note: "VAT included" },
      );
    expect(await drawn(line("minor", 1234))).toContain("€12.34");
    expect(await drawn(line("major", 12.34))).toContain("€12.34");
  });
});

describe("a filter chip over a price column", () => {
  const getDataType = (id: string) => dataTypes.get(id);
  const chip = (type: DataTypeConfig, value: number) =>
    formatFilterValue(
      { accessorKey: "total", mode: "greater_than", value },
      [{ value: "total", label: "Total", type }],
      getDataType,
      "en-US",
    );

  it("writes a minor column's value as the main unit of its currency", () => {
    expect(chip(priceType({ unit: "minor", currency: "USD" }), 1234)).toBe(
      "$12.34",
    );
    expect(chip(priceType({ unit: "minor" }), 1234)).toBe("€12.34");
  });

  it("writes a major column's value as it is", () => {
    expect(chip(priceType({ unit: "major", currency: "EUR" }), 12.34)).toBe(
      "€12.34",
    );
  });
});
