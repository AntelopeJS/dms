// @vitest-environment jsdom
/**
 * A relation cell draws the related row's picture next to its label: a stored
 * image through its read URL, an image URL as written.
 *
 * @packageDocumentation
 */
import { h, type App, type VNodeChild } from "vue";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { mountInBrowser, stubApiData } from "./helpers/api-data-runtime";
import type {
  DataType,
  DataTypeFormatter,
} from "../layers/dms-core/app/composables/data-types/useDataType";
import { Size } from "../layers/dms-core/app/types/size";
import { childOf } from "../layers/dms-ui/app/entries/composables/data-types/cellHelpers";
import { defined } from "./helpers/defined";

const READ_URL = "https://files.test/read/ada.png";

const authFetch = vi.fn(async () => ({ url: READ_URL }));
const formatters = new Map<string, DataTypeFormatter | undefined>();
let app: App | undefined;

beforeAll(async () => {
  stubApiData(authFetch);
  vi.stubGlobal("h", h);
  vi.stubGlobal("Size", Size);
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

afterEach(() => {
  app?.unmount();
  app = undefined;
  authFetch.mockClear();
});

function mountCell(avatar: string | { key: string }): HTMLElement {
  const cell = (): VNodeChild =>
    childOf(
      defined(formatters.get("relation"))(
        { _id: "u1", name: "Ada", avatar },
        "en-GB",
        { keyMapping: { label: "name", value: "_id", avatar: "avatar" } },
      ),
    );
  const mounted = mountInBrowser({ render: () => h("div", [cell()]) });
  app = mounted.app;
  return mounted.container;
}

const imageOf = (cell: HTMLElement) =>
  cell.querySelector("img")?.getAttribute("src");

it("draws a stored image through its read URL (fails when the image value is written as the address)", async () => {
  const cell = mountCell({ key: "avatars/ada.png" });
  await vi.waitFor(() => expect(imageOf(cell)).toBe(READ_URL));
  expect(cell.textContent).toContain("Ada");
});

it("draws an image URL as written (fails when every picture is read from the storage)", () => {
  expect(imageOf(mountCell("https://cdn.test/ada.png"))).toBe(
    "https://cdn.test/ada.png",
  );
  expect(authFetch).not.toHaveBeenCalled();
});
