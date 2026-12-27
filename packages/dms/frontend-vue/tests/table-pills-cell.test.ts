// @vitest-environment jsdom
/**
 * The `pills` cell draws a list of strings and related rows as outline role
 * pills, and the pill items a server styles per row in their own tone and
 * variant.
 *
 * @packageDocumentation
 */
import { createApp, defineComponent, h, type App } from "vue";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { defined } from "./helpers/defined";

type Formatter = NonNullable<DataType["formatter"]>["default"];

const registered = new Map<string, DataType["formatter"]>();

function stubLayerGlobals() {
  vi.stubGlobal("h", h);
  vi.stubGlobal("isObject", isObject);
  for (const name of [
    "formatNumber",
    "formatPrice",
    "formatPercentage",
    "formatDate",
    "getBooleanLabel",
  ]) {
    vi.stubGlobal(name, () => "");
  }

  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { t: (key: string) => `i18n:${key}`, locale: { value: "en" } },
  }));
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      registered.set(dataType.id, dataType.formatter),
  }));
}

let app: App | undefined;

function renderPills(
  value: Parameters<Formatter>[0],
  options: Parameters<Formatter>[2] = {},
): HTMLElement {
  const content = defined(registered.get("pills")).default(
    value,
    "en",
    options,
    {},
  );
  const container = document.createElement("div");
  app = createApp(defineComponent({ setup: () => () => content }));
  app.component("UIcon", defineComponent({ render: () => h("i") }));
  app.mount(container);
  return container;
}

const pillsOf = (cell: HTMLElement) =>
  [...defined(cell.firstElementChild).children].map((pill) => ({
    label: pill.textContent,
    className: pill.className,
  }));

beforeAll(async () => {
  stubLayerGlobals();
  const { registerDefaultDataTypes } =
    await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
  registerDefaultDataTypes();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
});

describe("pills cell", () => {
  it("draws strings and related rows as outline role pills, as before", () => {
    const strings = pillsOf(renderPills(["$roles.admin", "Billing"]));
    expect(strings.map((pill) => pill.label)).toEqual([
      "i18n:roles.admin",
      "Billing",
    ]);
    expect(defined(strings[0]).className).toContain("border-accented");
    app?.unmount();

    const rows = pillsOf(renderPills([{ _id: "r1", name: "Editor" }, "r2"]));
    expect(rows.map((pill) => pill.label)).toEqual(["Editor"]);
  });

  it("draws a pill item in its tone and variant, beside plain strings", () => {
    const pills = pillsOf(
      renderPills([
        { label: "EN", tone: "primary", variant: "soft" },
        { label: "DE", variant: "outline" },
        { label: "IT", tone: "success" },
        "ES",
      ]),
    );

    expect(pills.map((pill) => pill.label)).toEqual(["EN", "DE", "IT", "ES"]);
    expect(defined(pills[0]).className).toContain("text-primary");
    expect(defined(pills[0]).className).toContain("bg-(--dms-accent-tint)");
    expect(defined(pills[1]).className).toContain("border");
    expect(defined(pills[1]).className).toContain("bg-transparent");
    expect(defined(pills[2]).className).toContain("bg-success/12");
    expect(defined(pills[3]).className).toContain("border-accented");
  });

  it("draws a pill item without a tone nor a variant as a plain string", () => {
    const [pill] = pillsOf(renderPills([{ label: "FR" }]));
    expect(defined(pill).label).toBe("FR");
    expect(defined(pill).className).toContain("border-accented");
  });

  it("skips a related row whose label is null, as one without a label (fails when the pill reads null)", () => {
    const rows = pillsOf(
      renderPills([
        { _id: "r1", name: "Editor" },
        { _id: "r2", name: null },
      ]),
    );
    expect(rows.map((pill) => pill.label)).toEqual(["Editor"]);
  });

  it("names a select's values by their items (fails when a pill reads the stored value)", () => {
    const pills = pillsOf(
      renderPills(["eu_west", "unlisted"], {
        typeOptions: {
          items: [{ value: "eu_west", label: "$regions.eu_west" }],
        },
      }),
    );
    expect(pills.map((pill) => pill.label)).toEqual([
      "i18n:regions.eu_west",
      "unlisted",
    ]);
  });
});
