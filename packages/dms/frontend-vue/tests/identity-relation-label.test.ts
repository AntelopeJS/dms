import { h, isVNode } from "vue";
import { beforeAll, expect, it, vi } from "vitest";
import type {
  DataType,
  DataTypeFormatter,
} from "../layers/dms-core/app/composables/data-types/useDataType";
import { defined } from "./helpers/defined";

const formatters = new Map<string, DataTypeFormatter | undefined>();

beforeAll(async () => {
  vi.stubGlobal("h", h);
  for (const name of ["formatNumber", "formatPrice", "formatPercentage"]) {
    vi.stubGlobal(name, () => "");
  }
  vi.stubGlobal("useDmsApp", () => ({ $i18n: { t: (key: string) => key } }));
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) =>
      formatters.set(dataType.id, dataType.formatter?.default),
  }));
  const { registerDefaultDataTypes } =
    await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
  registerDefaultDataTypes();
});

function titleOf(
  value: Parameters<DataTypeFormatter>[0],
  options: Parameters<DataTypeFormatter>[2] = {},
) {
  const cell = defined(formatters.get("identity"))(value, "en", options, {});
  if (!isVNode(cell)) throw new Error("the identity cell is not a vnode");
  const title: unknown = cell.props?.title;
  return title;
}

it("names a related row by its label, else its key (fails when the row is stringified)", () => {
  const typeOptions = { keyMapping: { label: "title", value: "ref" } };
  expect(titleOf({ ref: "p-1", title: "Atlas" }, { typeOptions })).toBe(
    "Atlas",
  );
  expect(titleOf({ ref: "p-1", title: null }, { typeOptions })).toBe("p-1");
  expect(titleOf({ _id: "u1", name: "Ada" })).toBe("Ada");
});

it("keeps a plain value as the name (fails when only related rows are read)", () => {
  expect(titleOf("Ada")).toBe("Ada");
  expect(titleOf(1042)).toBe("1042");
});
