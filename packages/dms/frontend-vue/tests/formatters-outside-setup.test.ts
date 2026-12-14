// @vitest-environment jsdom
/**
 * A data-type formatter runs wherever a value is drawn — a footer summary, a
 * group header, a card field, a filter chip, an export — often with no
 * component setup active, where `useI18n()` throws ("Must be called at the
 * top of a `setup` function") and the page turns into the error page. Every
 * registered formatter must write its text through the application's
 * composer instead, in its active locale.
 *
 * @packageDocumentation
 */
import { createApp, defineComponent, h, isVNode, type VNodeChild } from "vue";
import { createI18n, useI18n } from "vue-i18n";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DataTypeConfig } from "../layers/dms-core/app/types/data-type";
import type { RenderableColumn } from "../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { Size } from "../layers/dms-core/app/types/size";
import * as formatterUtils from "../layers/dms-core/app/utils/formatter";
import { parse } from "../layers/dms-core/app/utils/stringTypeParser";
import * as typeChecks from "../layers/dms-core/app/utils/type-check";
import coreEn from "../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import coreFr from "../layers/dms-core/app/entries/i18n/locales/core-fr-FR.json";
import uiEn from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import uiFr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import { defined } from "./helpers/defined";

type Messages = { [key: string]: string | Messages };

const mergeMessages = (...sources: Messages[]): Messages =>
  sources.reduce<Messages>((merged, source) => {
    for (const [key, value] of Object.entries(source)) {
      const current = merged[key];
      merged[key] =
        typeChecks.isObject(current) && typeChecks.isObject(value)
          ? mergeMessages(current, value)
          : value;
    }
    return merged;
  }, {});

const i18n = createI18n({
  legacy: false,
  locale: "en-GB",
  fallbackLocale: "en-GB",
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    "en-GB": mergeMessages(coreEn, uiEn),
    "fr-FR": mergeMessages(coreFr, uiFr),
  },
});

const dataTypes = new Map<string, DataType>();

function stubLayerGlobals() {
  vi.stubGlobal("h", h);
  for (const [name, value] of Object.entries({
    ...formatterUtils,
    ...typeChecks,
    parse,
    Size,
  })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("useI18n", useI18n);
  vi.stubGlobal("useDmsApp", () => ({ $i18n: i18n.global }));
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      dataTypes.set(dataType.id, dataType),
    getDataType: (id: string) => dataTypes.get(id),
  }));
}

const SAMPLE_VALUES: unknown[] = [
  undefined,
  null,
  "",
  "text",
  "$dms.date.undefined",
  "https://example.com/image.png",
  0,
  42.5,
  true,
  false,
  "2026-10-17T10:00:00.000Z",
  [],
  ["first", "second"],
  [{ _id: "a", name: "First" }],
  ["2026-10-01", "2026-10-31"],
  { start: "2026-10-01", end: undefined },
  { _id: "a", name: "First" },
  { key: "$dms.date.undefined", params: {} },
];

const SAMPLE_OPTIONS: unknown[] = [undefined, {}, { multiple: true }];

function collectFormatterFailures(
  id: string,
  mode: string,
  format: NonNullable<DataType["formatter"]>[string],
  failures: string[],
) {
  for (const value of SAMPLE_VALUES) {
    for (const options of SAMPLE_OPTIONS) {
      try {
        format(value, "en-GB", options, {});
      } catch (error) {
        failures.push(
          `${id}.${mode}(${JSON.stringify(value)}, ${JSON.stringify(options)}): ${String(error)}`,
        );
      }
    }
  }
}

beforeAll(async () => {
  stubLayerGlobals();
  const { registerDefaultDataTypes } =
    await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
  registerDefaultDataTypes();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("data-type formatters outside a component setup", () => {
  it("registers the default types", () => {
    expect(dataTypes.size).toBeGreaterThan(20);
  });

  it("never throws, whatever the formatter and the value", () => {
    const failures: string[] = [];
    for (const [id, dataType] of dataTypes) {
      for (const [mode, format] of Object.entries(dataType.formatter ?? {})) {
        collectFormatterFailures(id, mode, format, failures);
      }
    }
    expect(failures).toEqual([]);
  });

  it("writes its texts in the application's active locale", () => {
    const date = defined(defined(dataTypes.get("date")).formatter);
    const count = defined(defined(dataTypes.get("array")).formatter).default;
    const english = date.default(undefined, "en-GB");
    const englishCount = count(["a", "b"], "en-GB");
    i18n.global.locale.value = "fr-FR";
    try {
      expect(date.default(undefined, "fr-FR")).not.toBe(english);
      expect(defined(date.cell)(undefined, "fr-FR")).toBe(
        i18n.global.t("dms.date.undefined"),
      );
      expect(count(["a", "b"], "fr-FR")).not.toBe(englishCount);
    } finally {
      i18n.global.locale.value = "en-GB";
    }
  });
});

function mountRenderer<R>(use: () => R) {
  let renderer: R | undefined;
  const app = createApp(
    defineComponent({
      setup() {
        renderer = use();
        return () => null;
      },
    }),
  );
  app.use(i18n);
  app.mount(document.createElement("div"));
  return {
    app,
    renderer: (): R => {
      if (renderer === undefined) throw new Error("setup did not run");
      return renderer;
    },
  };
}

const dataType = (
  id: string,
  options?: DataTypeConfig["inputComponent"]["options"],
): DataTypeConfig => ({
  id,
  compareModes: [],
  filterComponents: {},
  inputComponent: options === undefined ? {} : { options },
});

describe("the price formatter", () => {
  it("writes euros by default and the currency the field states", () => {
    const price = defined(defined(dataTypes.get("price")).formatter).default;
    expect(price(1200, "en-GB", undefined)).toBe("€12.00");
    expect(price(1200, "en-GB", { currency: "USD" })).toBe("US$12.00");
  });

  it("writes a column's currency into a footer sum and a display cell", async () => {
    const { useColumnValueRenderer } =
      await import("../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer");
    const { renderer, app } = mountRenderer(useColumnValueRenderer);
    try {
      const text = (node: VNodeChild): string => {
        if (isVNode(node) && typeChecks.isString(node.children)) {
          return node.children;
        }
        if (typeChecks.isString(node)) return node;
        throw new Error("the cell did not render as text");
      };
      const typed = {
        accessorKey: "total",
        type: dataType("price", { currency: "USD" }),
      } satisfies RenderableColumn;
      const displayed = {
        accessorKey: "total",
        type: dataType("number"),
        display: { type: "price", options: { currency: "USD" } },
      } satisfies RenderableColumn;
      expect(text(renderer().renderValue(typed, 500, undefined))).toBe(
        "US$5.00",
      );
      expect(text(renderer().renderValue(displayed, 500, undefined))).toBe(
        "US$5.00",
      );
    } finally {
      app.unmount();
    }
  });
});

describe("a catalog-like table drawn after its setup", () => {
  const columns = {
    image: { accessorKey: "image", type: dataType("image") },
    tags: { accessorKey: "tags", type: dataType("tags") },
    stock: {
      accessorKey: "stock",
      type: dataType("number", { suffix: " pcs" }),
    },
    state: {
      accessorKey: "state",
      type: dataType("select", {
        items: [{ label: "$dms.date.undefined", value: "a" }],
      }),
    },
    family: {
      accessorKey: "family",
      type: dataType("cascader_relation", {}),
    },
    price: {
      accessorKey: "price",
      type: dataType("price"),
      display: { type: "two_line", options: { subField: "unit" } },
    },
    released: { accessorKey: "released", type: dataType("date") },
    files: {
      accessorKey: "files",
      type: dataType("file", { multiple: true }),
    },
    description: { accessorKey: "description", type: dataType("rich_text") },
  } satisfies Record<string, RenderableColumn>;
  const row = {
    image: "https://example.com/product.png",
    tags: ["solar", "home"],
    stock: 12,
    state: "a",
    family: [{ _id: "f1", name: "Panels" }],
    price: 1499.9,
    unit: { key: "$dms.date.undefined", params: {} },
    released: undefined,
    files: ["a.pdf", "b.pdf"],
    description: { en: "<p>Panel</p>", fr: "<p>Panneau</p>" },
  };

  it("renders every column of a row with no setup active", async () => {
    const { useColumnValueRenderer } =
      await import("../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer");
    const { renderer, app } = mountRenderer(useColumnValueRenderer);
    try {
      for (const column of Object.values(columns)) {
        expect(() => renderer().renderColumnValue(column, row)).not.toThrow();
        expect(() =>
          renderer().renderColumnValue(column, row, "detail"),
        ).not.toThrow();
      }

      expect(() =>
        renderer().renderValue(columns.price, 9999, undefined),
      ).not.toThrow();
    } finally {
      app.unmount();
    }
  });
});
