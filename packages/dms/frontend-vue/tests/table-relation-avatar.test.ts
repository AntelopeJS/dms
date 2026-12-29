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
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { Size } from "../layers/dms-core/app/types/size";
import { childOf } from "../layers/dms-ui/app/entries/composables/data-types/cellHelpers";
import { registerDefaults } from "./helpers/default-data-types";
import { defined } from "./helpers/defined";

const READ_URL = "https://files.test/read/ada.png";

const authFetch = vi.fn(async () => ({ url: READ_URL }));
let dataTypes = new Map<string, DataType>();
let app: App | undefined;

beforeAll(() => {
  stubApiData(authFetch);
  dataTypes = registerDefaults({
    Size,
    useDmsApp: () => ({ $i18n: { t: (key: string) => key } }),
  });
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  authFetch.mockClear();
});

function mountCell(avatar: string | { key: string }): HTMLElement {
  const cell = (): VNodeChild =>
    childOf(
      defined(dataTypes.get("relation")?.formatter?.default)(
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
