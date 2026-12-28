// @vitest-environment jsdom
/**
 * What the column headers of a mounted TableView do and say.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ref } from "vue";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import type { MountConfig } from "./table-view-paging-display";
import { usePreferences } from "../layers/dms-core/app/composables/user/usePreferences";
import { tableViewColumn } from "./fixtures/tableViewColumn";
import type { TableCountQuery } from "../layers/dms-ui/app/entries/composables/table-view/useTableRows";

const apps: Array<{ unmount: () => void }> = [];
const queries: Array<TableCountQuery["query"]> = [];

async function mount(config: MountConfig) {
  const result = await mountTableView(config);
  apps.push(result.app);
  await settleTable();
  return result.container;
}

beforeEach(async () => {
  document.cookie = "dms-preferences=; path=/; max-age=0";
  localStorage.clear();
  queries.length = 0;
  await tableViewRuntime(
    async (url: string, options?: { query?: TableCountQuery["query"] }) => {
      if (url.endsWith("/list")) queries.push(options?.query ?? {});
      return { results: [], total: 0, offset: 0, limit: 10 };
    },
  );
  usePreferences().removePreference("tables");
});

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  vi.unstubAllGlobals();
});

it("turns the default descending sort around when its header is clicked, then back (fails when a click on it changes nothing)", async () => {
  const host = await mount({ defaultSort: { field: "name", desc: true } });
  const sorts = [];
  for (let clicks = 0; clicks < 3; clicks += 1) {
    sorts.push(host.querySelector("th[aria-sort]")?.getAttribute("aria-sort"));
    host
      .querySelector<HTMLElement>('th button:has(span[title="Name"])')
      ?.click();
    await settleTable();
  }
  expect(sorts).toEqual(["descending", "ascending", "descending"]);
  expect(queries.map(({ sortDirection }) => sortDirection)).toEqual([
    "desc",
    "asc",
    "desc",
    "asc",
  ]);
});

it("names its columns in the language the user switches to (fails when the headers keep the language of the first draw)", async () => {
  const locale = ref("en");
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (key: string) => `${locale.value}:${key}`,
  }));
  const host = await mount({
    columns: ["name", "city"].map((id) =>
      tableViewColumn(id, { enableSorting: true }, "string"),
    ),
  });
  const headers = () =>
    [...host.querySelectorAll("th span[title]")].map((label) =>
      label.getAttribute("title"),
    );
  expect(headers()).toEqual(["en:name", "en:city"]);
  locale.value = "fr";
  await settleTable();
  expect(headers()).toEqual(["fr:name", "fr:city"]);
});
