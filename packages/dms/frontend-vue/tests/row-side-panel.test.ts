// @vitest-environment jsdom
import { ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SIDE_PANEL_COOKIE } from "../layers/dms-ui/app/entries/composables/layout/sidePanelState";
import {
  ROW_SIDE_PANEL_ID,
  useRowSidePanelContent,
} from "../layers/dms-ui/app/entries/composables/layout/rowSidePanel";
import {
  registerUnsavedChanges,
  resetUnsavedChanges,
} from "../layers/dms-ui/app/entries/composables/unsaved-changes/registry";
import { useAppSidePanels } from "../layers/dms-ui/app/composables/useAppSidePanels";
import { useSidePanel } from "../layers/dms-ui/app/composables/useSidePanel";
import {
  counters,
  useDmsCookie,
  openPanelId,
  rows,
  panelAction,
  mountPanel,
  settle,
  query,
  title,
  position,
  shownName,
  press,
} from "./row-side-panel-runtime";
import { defined } from "./helpers/defined";

describe("sidePanel action target", () => {
  it("opens a docked panel on the row, the DMS drawing its header", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    expect(openPanelId()).toBe(ROW_SIDE_PANEL_ID);
    expect(
      query(host, "[data-dms-side-panel]")?.getAttribute("aria-label"),
    ).toBe("Request details");
    expect(title(host)).toBe("Request details");
    expect(position(host)).toBe("side_panel.position(1/3)");
    expect(shownName(host)).toBe("First");
    expect(useRowSidePanelContent().value?.rowKey).toBe("r1");
  });

  it("hands a bulk panel run from a row the row and the selection of that row", async () => {
    const { targets } = mountPanel();
    targets.handleCustomRowAction(panelAction({}, { bulk: true }), rows[0]);
    await settle();
    const content = useRowSidePanelContent().value;
    expect(content?.rowKey).toBe("r1");
    expect(content?.componentOptions).toMatchObject({
      selection: { ids: ["r1"], count: 1 },
    });
  });

  it("words the position with the action's own label", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(
      panelAction({ positionLabel: "$api.drawer.position" }),
      rows[1],
    );
    await settle();
    expect(position(host)).toBe("$api.drawer.position(2/3)");
  });

  it("titles the panel with the action's label when the target sets none", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction({ title: undefined }), rows[0]);
    await settle();
    expect(title(host)).toBe("Request");
  });

  it("closes a module's side panel: one panel at a time", async () => {
    const { targets } = mountPanel();
    useSidePanel("assistant").open();
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    expect(openPanelId()).toBe(ROW_SIDE_PANEL_ID);
  });
});

describe("row side panel navigation", () => {
  it("steps with the buttons, swapping the component in place", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    const prev = query(host, "[data-dms-row-side-panel-prev]");
    expect(prev?.hasAttribute("disabled")).toBe(true);
    query(host, "[data-dms-row-side-panel-next]")?.click();
    await settle();
    expect(shownName(host)).toBe("Second");
    expect(position(host)).toBe("side_panel.position(2/3)");
    expect(counters.panelMounts).toBe(2);
    expect(useRowSidePanelContent().value?.rowKey).toBe("r2");
  });

  it("steps with J and K and stops at the bounds", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction(), rows[1]);
    await settle();
    press("j");
    await settle();
    expect(shownName(host)).toBe("Third");
    expect(
      query(host, "[data-dms-row-side-panel-next]")?.hasAttribute("disabled"),
    ).toBe(true);
    press("j");
    await settle();
    expect(shownName(host)).toBe("Third");
    press("k");
    press("k");
    await settle();
    expect(shownName(host)).toBe("First");
    press("k");
    await settle();
    expect(position(host)).toBe("side_panel.position(1/3)");
  });

  it("ignores J and K typed into a field", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    const input = document.createElement("input");
    document.body.append(input);
    press("j", input);
    await settle();
    expect(shownName(host)).toBe("First");
  });

  it.each(["combobox", "listbox", "menu"])(
    "ignores J pressed in a %s (fails when the letter that picks an option also steps the row)",
    async (role) => {
      const { host, targets } = mountPanel();
      targets.handleCustomRowAction(panelAction(), rows[0]);
      await settle();
      const list = document.createElement("div");
      list.setAttribute("role", role);
      const option = list.appendChild(document.createElement("div"));
      document.body.append(list);
      press("j", option);
      await settle();
      expect(shownName(host)).toBe("First");
    },
  );

  it("ignores J under a dialog (fails when it steps the panel the dialog covers)", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-dismissable-layer", "");
    dialog.dataset.state = "open";
    document.body.append(dialog);
    press("j");
    await settle();
    expect(shownName(host)).toBe("First");
  });

  it("follows the rows the table shows", async () => {
    const shown = ref([...rows]);
    const { host, targets } = mountPanel(shown);
    targets.handleCustomRowAction(panelAction(), rows[1]);
    await settle();
    shown.value = [defined(rows[1])];
    await settle();
    expect(position(host)).toBe("side_panel.position(1/1)");
    shown.value = [defined(rows[0])];
    await settle();
    expect(position(host)).toBeUndefined();
    expect(query(host, "[data-dms-row-side-panel-next]")).toBeNull();
    expect(shownName(host)).toBe("Second");
  });
});

describe("row side panel title from the row", () => {
  it("names the open row with the target's rowTitle and its fields", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(
      panelAction({ rowTitle: "{name} ({_id})" }),
      rows[0],
    );
    await settle();
    expect(title(host)).toBe("First (r1)");
    expect(
      query(host, "[data-dms-side-panel]")?.getAttribute("aria-label"),
    ).toBe("Request details");
    query(host, "[data-dms-row-side-panel-next]")?.click();
    await settle();
    expect(title(host)).toBe("Second (r2)");
  });
});

describe("closing the row side panel", () => {
  it("closes from its button, unregistering the panel", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction({ deepLink: true }), rows[0]);
    await settle();
    query(host, "[data-dms-row-side-panel-close]")?.click();
    await settle();
    expect(query(host, "[data-dms-side-panel]")).toBeNull();
    expect(openPanelId()).toBeNull();
    expect(useAppSidePanels().panels.value).toEqual([]);
    expect(useRowSidePanelContent().value).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("closes on Escape, unless a field or another layer takes the key", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    const input = document.createElement("input");
    document.body.append(input);
    press("Escape", input);
    const handled = new KeyboardEvent("keydown", {
      key: "Escape",
      cancelable: true,
    });
    handled.preventDefault();
    window.dispatchEvent(handled);
    await settle();
    expect(query(host, "[data-dms-side-panel]")).not.toBeNull();
    press("Escape");
    await settle();
    expect(query(host, "[data-dms-side-panel]")).toBeNull();
  });

  it("closes when another side panel opens, and when its table goes", async () => {
    const { host, targets, showTable } = mountPanel();
    targets.handleCustomRowAction(panelAction({ deepLink: true }), rows[0]);
    await settle();
    useSidePanel("assistant").open();
    await settle();
    expect(useRowSidePanelContent().value).toBeNull();
    expect(window.location.search).toBe("");
    expect(openPanelId()).toBe("assistant");

    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    showTable.value = false;
    await settle();
    expect(query(host, "[data-dms-side-panel]")).toBeNull();
    expect(openPanelId()).toBeNull();
  });

  it("closes and refreshes the table once the component saved", async () => {
    const { host, targets } = mountPanel();
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    query(host, "[data-save]")?.click();
    await settle();
    expect(query(host, "[data-dms-side-panel]")).toBeNull();
    expect(counters.refreshes).toBe(1);
  });

  it("shows no empty panel for a stale cookie naming it", async () => {
    useDmsCookie(SIDE_PANEL_COOKIE).value = {
      openId: ROW_SIDE_PANEL_ID,
      widths: {},
    };
    const { host } = mountPanel();
    await settle();
    expect(query(host, "[data-dms-side-panel]")).toBeNull();
  });
});

describe("a row side panel whose form holds unsaved changes", () => {
  afterEach(resetUnsavedChanges);

  const openDirty = async (shouldLeave: boolean) => {
    const mounted = mountPanel();
    mounted.targets.handleCustomRowAction(panelAction(), rows[0]);
    await settle();
    const prompt = vi.fn(async () => shouldLeave);
    registerUnsavedChanges(
      { isDirty: () => true, element: () => query(mounted.host, "[data-run]") },
      prompt,
    );
    return { ...mounted, prompt };
  };
  type Dirty = Awaited<ReturnType<typeof openDirty>>;
  const answered = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await settle();
  };

  it.each<[string, (panel: Dirty) => void]>([
    ["J", () => press("j")],
    ["Escape", () => press("Escape")],
    [
      "the close button",
      ({ host }) => query(host, "[data-dms-row-side-panel-close]")?.click(),
    ],
    [
      "another row",
      ({ targets }) => targets.handleCustomRowAction(panelAction(), rows[2]),
    ],
  ])(
    "keeps its row on %s when the user keeps editing (fails when the form is dropped unasked)",
    async (_way, leave) => {
      const panel = await openDirty(false);
      leave(panel);
      await answered();
      expect(shownName(panel.host)).toBe("First");
      expect(panel.prompt).toHaveBeenCalledOnce();
    },
  );

  it("closes once the user discards (fails when the answer is ignored)", async () => {
    const { host } = await openDirty(true);
    press("Escape");
    await answered();
    expect(query(host, "[data-dms-side-panel]")).toBeNull();
  });

  it("asks nothing for the row it already shows (fails when a click on it asks)", async () => {
    const { host, targets, prompt } = await openDirty(false);
    targets.handleCustomRowAction(panelAction(), rows[0]);
    await answered();
    expect(prompt).not.toHaveBeenCalled();
    expect(counters.panelMounts).toBe(1);
    expect(shownName(host)).toBe("First");
  });
});
