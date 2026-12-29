import { ref, shallowRef } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FormContainerType,
  TableRowAction,
} from "../layers/dms-ui/app/entries/composables/table-view/types";
import { fetchClientMock } from "./fixtures/unusedApi";
import type { useDrawer } from "../layers/dms-ui/app/composables/containers/useDrawer";
import { stubRowActions } from "./helpers/table-row-actions";

vi.stubGlobal("ref", ref);
vi.stubGlobal("shallowRef", shallowRef);
const { useTableRowActions } =
  await import("../layers/dms-ui/app/entries/composables/table-view/useTableViewRowActions");

describe("a table view's drawer form", () => {
  const openDrawer = vi.fn<ReturnType<typeof useDrawer>["open"]>();

  beforeEach(() => {
    openDrawer.mockReset();
    stubRowActions({ useDrawer: () => ({ open: openDrawer }) });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.stubGlobal("ref", ref);
  });

  const openedFrom = (direction?: "bottom" | "right") => {
    useTableRowActions({
      api: fetchClientMock(),
      location: "/api/task",
      columns: [],
      componentId: "table",
      pageId: "tasks",
      formContainer: { type: FormContainerType.drawer, direction },
      formComponents: {
        new: {
          componentName: "DmsFormBlock",
          options: { componentId: "form", pageId: "tasks" },
        },
      },
    }).createFormContainer({ action: TableRowAction.new });
    const [options] = openDrawer.mock.lastCall ?? [];
    return options?.direction;
  };

  it("slides in from the direction formContainer names (fails when direction is dropped)", () => {
    expect(openedFrom("right")).toBe("right");
  });

  it("slides in from the bottom when formContainer names no direction", () => {
    expect(openedFrom()).toBe("bottom");
    expect(openedFrom("bottom")).toBe("bottom");
  });
});
