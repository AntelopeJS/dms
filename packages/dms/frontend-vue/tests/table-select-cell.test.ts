// @vitest-environment jsdom
/**
 * The `select` cell draws a plain label without icon or color, a status pill
 * when the item carries a textColor or iconColor, and an icon beside its label
 * when it carries an icon alone.
 *
 * @packageDocumentation
 */
import { createApp, defineComponent, type App } from "vue";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { registerDefaults } from "./helpers/default-data-types";
import { defined } from "./helpers/defined";

type Formatter = NonNullable<DataType["formatter"]>["default"];

let dataTypes = new Map<string, DataType>();
let app: App | undefined;

const ITEMS = [
  { value: "plain", label: "$status.plain" },
  { value: "ok", label: "$status.ok", textColor: "success" },
  { value: "warn", label: "$status.warn", iconColor: "warning" },
  { value: "icon_only", label: "$status.icon", icon: "i-ph-star" },
];

function formatSelect(value: Parameters<Formatter>[0]) {
  return defined(dataTypes.get("select")?.formatter).default(
    value,
    "en",
    { items: ITEMS },
    {},
  );
}

function renderSelect(value: Parameters<Formatter>[0]): HTMLElement {
  const content = formatSelect(value);
  const container = document.createElement("div");
  app = createApp(defineComponent({ setup: () => () => content }));
  app.mount(container);
  return container;
}

beforeAll(() => {
  dataTypes = registerDefaults({
    useDmsApp: () => ({
      $i18n: { t: (key: string) => `i18n:${key}`, locale: { value: "en" } },
    }),
  });
});

afterEach(() => {
  app?.unmount();
  app = undefined;
});

describe("select cell", () => {
  it("returns the translated label string for a plain item and joins plain arrays", () => {
    expect(formatSelect("plain")).toBe("i18n:status.plain");
    expect(formatSelect(["plain", "unknown"])).toBe(
      "i18n:status.plain, unknown",
    );
  });

  it("renders a status pill when the item has a textColor or iconColor", () => {
    const ok = renderSelect("ok");
    expect(ok.textContent).toBe("i18n:status.ok");
    expect(ok.innerHTML).toContain("text-success");
    app?.unmount();

    const warn = renderSelect("warn");
    expect(warn.textContent).toBe("i18n:status.warn");
    expect(warn.innerHTML).toContain("text-warning");
  });

  it("renders the icon beside the label when the item has an icon and no color", () => {
    const cell = renderSelect("icon_only");
    expect(cell.textContent).toBe("i18n:status.icon");
    expect(cell.querySelector("svg.size-4")).not.toBeNull();
  });
});
