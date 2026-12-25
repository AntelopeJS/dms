// @vitest-environment jsdom
/**
 * What a table view does on arrival because its address asks for it.
 *
 * @packageDocumentation
 */
import { reactive, type Component } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";

interface Overlay {
  componentOptions?: { submitDefaults?: object; submitUrl?: string };
}

type MountConfig = NonNullable<Parameters<typeof mountTableView>[0]>;

const ROW = { _id: "r1", name: "First" };

const apps: Array<{ unmount: () => void }> = [];
const overlays: Overlay[] = [];

async function arrive(query: Record<string, string>, config: MountConfig) {
  vi.stubGlobal("useDmsRoute", () => reactive({ path: "/orders", query }));
  vi.stubGlobal("useDmsRouter", () => ({ replace: async () => {} }));
  const { app } = await mountTableView({ isSoleTableView: true, ...config });
  apps.push(app);
  for (let turn = 0; turn < 4; turn += 1) await settleTable();
}

beforeEach(async () => {
  localStorage.clear();
  overlays.length = 0;
  await tableViewRuntime(async () => ({
    results: [ROW],
    total: 1,
    offset: 0,
    limit: 10,
  }));
  vi.stubGlobal("findPageRoute", () => undefined);
  vi.stubGlobal(
    "navigateDms",
    vi.fn(async () => {}),
  );
  vi.stubGlobal("useOverlay", () => ({
    create: (_component: Component, { props }: { props: Overlay }) => ({
      open: async () => {
        overlays.push(props);
        return false;
      },
      close: () => {},
    }),
  }));
});

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  vi.unstubAllGlobals();
});

describe("a row the address names", () => {
  it("opens its edit form without the filters of the address, which only a new row takes", async () => {
    const form = {
      componentName: "DmsFormBlock",
      options: { componentId: "form", pageId: "orders", submitUrl: "/x" },
    };
    const config: MountConfig = {
      rowActions: { edit: true, add: true },
      formComponents: { edit: form, new: form },
      queryParamFilters: { status: { field: "status" } },
    };
    await arrive({ record: "r1", status: "paid" }, config);
    await arrive(
      { quickAction: "add", quickActionComponent: "orders", status: "paid" },
      config,
    );
    const options = overlays.map((overlay) => overlay.componentOptions);
    expect(options).toHaveLength(2);
    expect(options[0]).toMatchObject({ submitUrl: "/x" });
    expect(options[0]).not.toHaveProperty("submitDefaults");
    expect(options[1]?.submitDefaults).toEqual({ status: "paid" });
  });
});
