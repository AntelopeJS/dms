// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LOYALTY_BANNER,
  openComponents,
  settle,
} from "./helpers/components-focus";
import type { MountedViewer } from "./helpers/mockup-runtime";

let viewer: MountedViewer;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const center = () =>
  find("[data-dms-focus-center]")?.dataset.dmsFocusCenter ?? null;
const selectedCard = () =>
  find("[data-dms-component-card][data-selected]")?.dataset.dmsComponentCard ??
  null;

async function select(card: string): Promise<void> {
  find(`[data-dms-component-card="${card}"]`)?.click();
  await settle();
}

beforeEach(async () => {
  ({ viewer } = await openComponents());
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the selection pill on the Components tab", () => {
  const pill = () => find("[data-dms-selection-pill]");
  const inspect = () => find("[data-dms-selection-action]");
  const isolate = () => find("[data-dms-selection-isolate]");
  const rightDrawer = () =>
    find('[data-dms-components-mode] [data-dms-drawer="right"]');
  const rightRail = () =>
    find('[data-dms-components-mode] [data-dms-drawer-rail="right"]');
  const click = async (target: HTMLElement | null) => {
    target?.click();
    await settle();
  };

  it("shows nothing while nothing is selected, then names the selected card with Inspect and Focus, at the height the other tabs use (fails when the pill shows on a bare canvas, or sits at its own height)", async () => {
    expect(pill()).toBeNull();

    await select("block:TableView");

    expect(pill()?.dataset.dmsSelectionPill).toBe("components");
    expect(pill()?.textContent).toContain("Table view");
    expect(pill()?.parentElement?.className).toContain("top-13.25");
    expect(inspect()?.textContent?.trim()).toBe("dms.mockup.database_inspect");
    expect(isolate()?.textContent?.trim()).toBe("dms.mockup.overview_isolate");
    expect(isolate()?.dataset.dmsSelectionIsolate).toBe("off");
  });

  it("opens the deep view on the selected card with Focus, reads Show all components while it is open, and leaves it with the same button (fails when Focus does not open the deep view, or its pressed state does not leave it)", async () => {
    await select("block:TableView");

    await click(isolate());

    expect(center()).toBe("block:TableView");
    expect(isolate()?.dataset.dmsSelectionIsolate).toBe("on");
    expect(isolate()?.getAttribute("aria-pressed")).toBe("true");
    expect(isolate()?.textContent?.trim()).toBe(
      "dms.mockup.components_show_all",
    );

    await click(isolate());

    expect(find("[data-dms-focus-view]")).toBeNull();
    expect(selectedCard()).toBe("block:TableView");
    expect(document.activeElement).toBe(find("[data-dms-components-viewport]"));
    expect(isolate()?.dataset.dmsSelectionIsolate).toBe("off");
  });

  it("names the node in focus in the deep view, a card the canvas does not draw included, and offers no Inspect for a node nothing selects (fails when the pill keeps the card selected before, or offers Inspect with nothing for the inspector to show)", async () => {
    await select("block:TableView");
    await click(isolate());
    expect(pill()?.textContent).toContain("Table view");
    expect(inspect()).not.toBeNull();

    viewer.unmount();
    vi.unstubAllGlobals();
    ({ viewer } = await openComponents(
      { name: "demo", page: "orders", focus: "registry:DmsSectionHeader" },
      [],
      [LOYALTY_BANNER],
    ));

    expect(center()).toBe("registry:DmsSectionHeader");
    expect(pill()?.textContent).toContain("DmsSectionHeader");
    expect(inspect()).toBeNull();
    expect(
      find(
        '[data-dms-components-mode] [data-dms-drawer="right"] [data-dms-components-inspector-empty]',
      ),
    ).not.toBeNull();
  });

  it("offers no Inspect once the deep view walks from the selected card to a node of no card, which keeps the card selected (fails when Inspect stays and opens that card under the node's name)", async () => {
    viewer.unmount();
    vi.unstubAllGlobals();
    ({ viewer } = await openComponents(undefined, [], [LOYALTY_BANNER]));
    await select("composition:loyalty-banner");
    await click(isolate());
    expect(inspect()).not.toBeNull();

    await click(
      find(
        '[data-dms-focus-column="-1"] [data-dms-focus-node="registry:DmsSectionHeader"]',
      ),
    );

    expect(center()).toBe("registry:DmsSectionHeader");
    expect(selectedCard()).toBe("composition:loyalty-banner");
    expect(pill()?.textContent).toContain("DmsSectionHeader");
    expect(inspect()).toBeNull();
  });

  it("unfolds the inspector from a folded rail with Inspect (fails when Inspect does nothing while the drawer is folded)", async () => {
    await select("block:TableView");
    await click(
      find(
        '[data-dms-components-mode] [data-dms-drawer="right"] [data-dms-drawer-toggle]',
      ),
    );
    expect(rightDrawer()).toBeNull();
    expect(rightRail()).not.toBeNull();

    await click(inspect());

    expect(rightDrawer()).not.toBeNull();
  });

  it("hides while the quick jump is open (fails when the pill stays over the jump's field)", async () => {
    await select("block:TableView");
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
    );
    await settle();

    expect(find("[data-dms-quick-jump-input]")).not.toBeNull();
    expect(pill()).toBeNull();
  });
});
