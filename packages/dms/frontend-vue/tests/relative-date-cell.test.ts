// @vitest-environment jsdom
/**
 * The `relative_date` cell (`RelativeDateDisplay`): a browser hydrating a
 * server render measures "3 min ago" from the instant the server rendered
 * at, so a date on a minute's edge hydrates as the server wrote it, and a
 * later render follows the clock.
 *
 * @packageDocumentation
 */
import { defineComponent, h } from "vue";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import {
  engine,
  hydrate,
  mountInBrowser,
  serverRender,
} from "./helpers/api-data-runtime";
import { registerDefaults } from "./helpers/default-data-types";
import { defined } from "./helpers/defined";

let dataTypes = new Map<string, DataType>();

beforeAll(() => {
  dataTypes = registerDefaults({
    useTranslation: () => ({ processI18n: String }),
    useDmsApp: () => ({ $i18n: { t: String } }),
    useDmsState: engine.useDmsState,
    isDmsHydrating: engine.isDmsHydrating,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

const DATE = new Date("2026-10-17T12:00:00Z");
const SECOND = 1000;

const SERVER_AT = DATE.getTime() + 209 * SECOND;
const BROWSER_AT = DATE.getTime() + 211 * SECOND;

const Cell = defineComponent({
  setup: () => () =>
    defined(dataTypes.get("relative_date")?.formatter?.default)(
      DATE.toISOString(),
      "en-GB",
      {},
      {},
    ),
});
const Row = { render: () => h("div", [h(Cell)]) };

async function renderOnServer() {
  const browserWindow = globalThis.window;
  vi.stubGlobal("window", undefined);
  try {
    return await serverRender(Row);
  } finally {
    vi.stubGlobal("window", browserWindow);
  }
}

describe("relative date cell", () => {
  it("hydrates the text the server measured, on a minute's edge", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: SERVER_AT });
    const { html, payload } = await renderOnServer();
    expect(html).toContain("3 min ago");

    vi.setSystemTime(BROWSER_AT);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { app, container } = hydrate(Row, html, payload);
    const mismatches = [...warn.mock.calls, ...error.mock.calls].filter(
      (call) => /hydration/i.test(String(call[0])),
    );
    warn.mockRestore();
    error.mockRestore();
    expect(mismatches).toEqual([]);
    expect(container.textContent).toBe("3 min ago");
    app.unmount();
  });

  it("follows the clock in a render that hydrates nothing", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BROWSER_AT });
    const { app, container } = mountInBrowser(Row);
    expect(container.textContent).toBe("4 min ago");
    app.unmount();
  });
});

describe("relative date cell, day style", () => {
  const NOW = new Date("2026-10-17T12:00:00Z").getTime();
  const DayCell = (value: string) =>
    defineComponent({
      setup: () => () =>
        defined(dataTypes.get("relative_date")?.formatter?.default)(
          value,
          "en-GB",
          { style: "day" },
          {},
        ),
    });
  const shown = (value: string) => {
    const { app, container } = mountInBrowser(DayCell(value));
    const text = container.textContent;
    app.unmount();
    return text;
  };

  it("names the year of a date in another year", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    expect(shown("2018-04-02T12:00:00Z")).toBe("2 Apr 2018");
    expect(shown("2027-01-05T12:00:00Z")).toBe("5 Jan 2027");
  });

  it("leaves the year out of a date this year", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    expect(shown("2026-04-02T12:00:00Z")).toBe("2 Apr");
  });
});
