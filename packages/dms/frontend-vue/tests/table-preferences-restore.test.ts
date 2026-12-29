// @vitest-environment jsdom
import { createApp, h, nextTick, shallowRef } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTablePreferences } from "../layers/dms-ui/app/entries/composables/table-view/useTablePreferences";
import { stubPreferences } from "./helpers/preferences-stub";

const COMPONENT_ID = "orders";
const PAGE_ID = "sales.orders";

beforeEach(() => {
  stubPreferences();
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a table's browser-only state restored once mounted", () => {
  it("is left as it is when it already holds the stored value", async () => {
    const order = ["select", "name", "actions"];
    useTablePreferences(COMPONENT_ID, PAGE_ID).set("columnOrder", order, []);
    const columnOrder = shallowRef(order);
    const app = createApp({
      setup() {
        useTablePreferences(COMPONENT_ID, PAGE_ID).restore(
          "columnOrder",
          columnOrder,
        );
        return () => h("span", columnOrder.value.join());
      },
    });

    app.mount(document.createElement("div"));
    await nextTick();

    expect(columnOrder.value).toBe(order);
    app.unmount();
  });
});
