// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openComponents, settle } from "./helpers/components-focus";
import { openSearch, pickInSearch } from "./helpers/mockup-search-pick";
import type { MountedViewer } from "./helpers/mockup-runtime";

let viewer: MountedViewer;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

beforeEach(async () => {
  ({ viewer } = await openComponents());
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("Ctrl K in the Design system tab", () => {
  it("opens the mockup search, which lists the components of the canvas (fails while the tab takes the key for a jump of its own)", async () => {
    expect(find("[data-dms-components-mode]")).not.toBeNull();

    const field = await openSearch(viewer.host);

    expect(field.closest("[data-dms-mockup-search-dialog]")).not.toBeNull();
    field.value = "Table view";
    field.dispatchEvent(new Event("input"));
    await settle();
    expect(
      find("[data-dms-mockup-search-row]")?.dataset.dmsMockupSearchRow,
    ).toBe("Table view");
  });

  it("gives the keyboard to the canvas after a pick in the search that the top bar's button opened, where the dialog would give it back to the button (fails when the focus stays on the button)", async () => {
    const button = find("[data-dms-mockup-search]");
    button?.focus();
    button?.click();
    await settle();
    const field = find("[data-dms-mockup-search-dialog] input");
    if (!(field instanceof HTMLInputElement)) throw new Error("no search");

    await pickInSearch(viewer.host, field, "Table view");

    expect(
      find("[data-dms-component-card][data-selected]")?.dataset
        .dmsComponentCard,
    ).toBe("block:TableView");
    expect(document.activeElement).toBe(find("[data-dms-components-viewport]"));
  });

  it("leaves the focus to the control that opened the search when it closes on nothing picked (fails when every close hands the keyboard to the canvas)", async () => {
    const button = find("[data-dms-mockup-search]");
    button?.focus();
    button?.click();
    await settle();
    const field = find("[data-dms-mockup-search-dialog] input");
    if (!(field instanceof HTMLInputElement)) throw new Error("no search");

    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await settle();

    expect(find("[data-dms-mockup-search-dialog]")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
