// @vitest-environment jsdom
/**
 * A cell of a `DateType` column that holds a range (`{ start, end }`, or the
 * pair `[start, end]`) or several dates writes every date it holds.
 *
 * @packageDocumentation
 */
import { h, ref, render, type VNodeChild } from "vue";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as formatterUtils from "../layers/dms-core/app/utils/formatter";
import * as typeChecks from "../layers/dms-core/app/utils/type-check";
import {
  type ColumnValueSurface,
  useColumnValueRenderer,
} from "../layers/dms-ui/app/entries/composables/data-types/useColumnValueRenderer";
import { dataTypeConfig, registerDefaults } from "./helpers/default-data-types";

const START = "2026-01-10T12:00:00.000Z";
const END = "2026-01-20T12:00:00.000Z";

function drawn(
  options: { range?: boolean; multiple?: boolean },
  value: string[] | { start: string; end: string },
  surface?: ColumnValueSurface,
): string | null {
  const { renderColumnValue } = useColumnValueRenderer();
  const cell: VNodeChild = renderColumnValue(
    { accessorKey: "stay", type: dataTypeConfig("date", options) },
    { stay: value },
    surface,
  );
  const host = document.createElement("div");
  render(h("div", [cell]), host);
  return host.textContent;
}

beforeAll(() => {
  const i18n = { t: (key: string) => key, locale: ref("en-GB") };
  registerDefaults({
    ...formatterUtils,
    ...typeChecks,
    useI18n: () => i18n,
    useDmsApp: () => ({ $i18n: i18n }),
  });
});

afterAll(() => vi.unstubAllGlobals());

it("writes both ends of a range (fails when the range is read as one date)", () => {
  const range = { range: true };
  expect(drawn(range, { start: START, end: END })).toBe(
    "10 Jan 2026 - 20 Jan 2026",
  );
  expect(drawn(range, [START, END])).toBe("10 Jan 2026 - 20 Jan 2026");
  expect(drawn(range, { start: START, end: END }, "detail")).toBe(
    "10 January 2026 - 20 January 2026",
  );
});

it("writes each of several dates (fails when the list is read as one date, or as a range)", () => {
  expect(drawn({ multiple: true }, [START, END])).toBe(
    "10 Jan 2026, 20 Jan 2026",
  );
});
