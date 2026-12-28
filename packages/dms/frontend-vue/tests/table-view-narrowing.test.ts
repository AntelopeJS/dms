// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { App, Component } from "vue";
import { defineShortcuts } from "@nuxt/ui/runtime/composables/defineShortcuts.js";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";
import { engine } from "./helpers/api-data-runtime";
import {
  arrivalConfig,
  PAGING_DISPLAY_NAME,
  PagingDisplay,
  type MountConfig,
} from "./table-view-paging-display";
import { usePreferences } from "../layers/dms-core/app/composables/user/usePreferences";
import { UInput } from "./helpers/mockup-ui-stubs";
import type { TableCountQuery } from "../layers/dms-ui/app/entries/composables/table-view/useTableRows";

const apps: Array<{ unmount: () => void }> = [];
const queries: Array<TableCountQuery["query"]> = [];
let total = 0;

async function mount(config: MountConfig = {}, prepare?: (app: App) => void) {
  const result = await mountTableView(config, prepare);
  apps.push(result.app);
  return result.container;
}

function click(host: HTMLElement, selector: string) {
  const button = host.querySelector(selector);
  if (!(button instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
  button.click();
}

function clickText(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label,
  );
  if (!button) throw new Error(`Missing ${label}`);
  button.click();
}

function unmount() {
  apps.pop()?.unmount();
}

function arrive(query: Record<string, string>) {
  Object.assign(engine.useDmsRoute(), { path: "/orders", query });
  window.history.replaceState(
    null,
    "",
    `/orders?${new URLSearchParams(query)}`,
  );
}

beforeEach(async () => {
  document.cookie = "dms-preferences=; path=/; max-age=0";
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  queries.length = 0;
  total = 0;
  await tableViewRuntime(
    async (url: string, options?: { query?: TableCountQuery["query"] }) => {
      if (url.endsWith("/list")) queries.push(options?.query ?? {});
      return { results: [], total, offset: 0, limit: 10 };
    },
  );
  vi.stubGlobal("resolveDmsComponent", (name: string) =>
    name === PAGING_DISPLAY_NAME ? PagingDisplay : undefined,
  );
  usePreferences().removePreference("tables");
});

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  vi.unstubAllGlobals();
});

const searchableConfig: MountConfig = {
  ...arrivalConfig,
  defaultDisplay: "test:paging",
  searchable: true,
  tabs: [
    {
      id: "open",
      label: "Open",
      filter: { accessorKey: "name", mode: "is", value: "open" },
    },
  ],
};

async function mountOnFourthPage(config: MountConfig) {
  total = 100;
  const host = await mount(config, (app) => {
    app.component("UInput", UInput);
  });
  await settleTable();
  click(host, "#remember-page");
  await settleTable();
  expect(queries.at(-1)?.offset).toBe(72);
  return host;
}

it("lists a tab from its first page (fails when it opens on the page of the tab left)", async () => {
  const host = await mountOnFourthPage(searchableConfig);
  clickText(host, "Open");
  await settleTable();
  expect(queries.at(-1)).toMatchObject({ filter_name: "is:open", offset: 0 });
});

it("lists a search from its first page (fails when it opens on the page of the whole list)", async () => {
  const host = await mountOnFourthPage(searchableConfig);
  click(host, 'button[aria-label="dms.table.search_open"]');
  await settleTable();
  const search = host.querySelector("input");
  if (!search) throw new Error("Missing search field");
  search.value = "ada";
  search.dispatchEvent(new Event("input"));
  await vi.waitFor(() => expect(queries.at(-1)?.search).toBe("ada"));
  expect(queries.at(-1)?.offset).toBe(0);
});

it("comes back to the page left in a view that searches (fails when the view's own search, applied again on arrival, lists its first page)", async () => {
  const config: MountConfig = {
    ...searchableConfig,
    views: {
      layout: "strip",
      items: [
        { id: "ada", label: "Ada", search: "ada", display: "test:paging" },
      ],
      defaultView: "ada",
    },
  };
  await mountOnFourthPage(config);
  unmount();
  queries.length = 0;
  await mount(config);
  await vi.waitFor(() => expect(queries.at(-1)?.search).toBe("ada"));
  expect(queries.at(-1)?.offset).toBe(72);
});

it("opens the All tab for a link naming a tab the table does not have (fails when no tab is drawn open)", async () => {
  const host = await mount(arrivalConfig, () => {
    arrive({ tab: "gone" });
  });
  await settleTable();
  expect(
    host.querySelector('button[aria-current="true"]')?.textContent?.trim(),
  ).toBe("dms.table.tabs.all");
});

it("asks the add action's confirmation on Shift+N, as the Add button does (fails when the shortcut opens the form at once)", async () => {
  const opened: Array<string | undefined> = [];
  vi.stubGlobal("defineShortcuts", defineShortcuts);
  vi.stubGlobal("useOverlay", () => ({
    create: (
      _component: Component,
      { props }: { props: { title?: string } },
    ) => ({
      open: async () => {
        opened.push(props.title);
        return false;
      },
      close: () => {},
    }),
  }));
  await mount({
    rowActions: { add: { confirm: { title: "Open a new order?" } } },
    formComponents: {
      new: {
        componentName: "DmsFormBlock",
        options: { pageId: "orders", componentId: "form" },
      },
    },
  });
  await settleTable();
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "N",
      code: "KeyN",
      shiftKey: true,
      bubbles: true,
    }),
  );
  await settleTable();
  await settleTable();
  expect(opened).toEqual(["Open a new order?"]);
});

it("clears a default filter back to its own compare mode (fails when the mode a view gave it stays)", async () => {
  const host = await mount({
    defaultFilters: [{ accessorKey: "name", mode: "is", value: "open" }],
    views: {
      layout: "strip",
      items: [
        {
          id: "started",
          label: "Started",
          filters: [{ accessorKey: "name", mode: "is_not", value: "draft" }],
        },
      ],
    },
  });
  await settleTable();
  clickText(host, "Started");
  await settleTable();
  click(host, '[label="dms.table.clear_filters"]');
  await settleTable();
  expect(queries.at(-1)?.filter_name).toBe("is:open");
});

it("lists by the compare mode a view gave a default filter on its own value after a reload (fails when only a changed value is stored)", async () => {
  const config: MountConfig = {
    defaultFilters: [{ accessorKey: "name", mode: "is", value: "open" }],
    views: {
      layout: "strip",
      items: [
        {
          id: "others",
          label: "Others",
          filters: [{ accessorKey: "name", mode: "is_not", value: "open" }],
        },
      ],
    },
  };
  const host = await mount(config);
  await settleTable();
  clickText(host, "Others");
  await settleTable();
  expect(queries.at(-1)?.filter_name).toBe("is_not:open");
  unmount();
  queries.length = 0;
  await mount(config);
  await settleTable();
  expect(queries.at(-1)?.filter_name).toBe("is_not:open");
});

it("lists by both default filters of one column after a reload (fails when the second takes the first one's value)", async () => {
  const config: MountConfig = {
    defaultFilters: [
      { accessorKey: "name", mode: "after", value: "a" },
      { accessorKey: "name", mode: "before", value: "m" },
    ],
    views: {
      layout: "strip",
      items: [
        {
          id: "late",
          label: "Late",
          filters: [{ accessorKey: "name", mode: "before", value: "z" }],
        },
      ],
    },
  };
  const host = await mount(config);
  await settleTable();
  expect(queries.at(-1)?.filter_name).toEqual(["after:a", "before:m"]);
  clickText(host, "Late");
  await settleTable();
  unmount();
  queries.length = 0;
  await mount(config);
  await settleTable();
  expect(queries.at(-1)?.filter_name).toEqual(["after:a", "before:z"]);
});
