// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { USlider } from "./helpers/mockup-ui-stand-ins";

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };

let viewer: MountedViewer;
let isMounted = false;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function press(key: string) {
  find("[data-dms-components-viewport]")?.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true }),
  );
  await settle();
}

const selectedCard = () =>
  find("[data-dms-component-card][data-selected]")?.dataset.dmsComponentCard ??
  null;

beforeEach(async () => {
  stubMockupRuntime({ design: fakeDesign() });
  viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN, USlider });
  isMounted = true;
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
  find("[data-dms-workshop-sample='button:neutral-outline:rest']")?.click();
  await settle();
});

afterEach(() => {
  if (isMounted) viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the inspector drawer", () => {
  const drawer = () =>
    find(
      '[data-dms-components-mode] [data-dms-drawer="right"], [data-dms-components-mode] [data-dms-drawer-rail="right"]',
    );

  it("is there while a card is selected (fails when the inspector never shows)", () => {
    expect(selectedCard()).toBe("buttons");
    expect(drawer()?.hasAttribute("data-dms-drawer")).toBe(true);
  });

  it("stays, rail included, with nothing selected and says nothing is selected, then shows the next card clicked (fails when the drawer vanishes with the selection, so the rail cannot be folded or opened, or keeps the old card's header)", async () => {
    await press("Escape");
    await press("Escape");
    expect(selectedCard()).toBeNull();

    expect(drawer()?.hasAttribute("data-dms-drawer")).toBe(true);
    expect(find("[data-dms-components-inspector-empty]")).not.toBeNull();
    expect(find("[data-dms-components-inspector-title]")).toBeNull();
    expect(find("[data-dms-components-empty]")).toBeNull();

    find("[data-dms-workshop-sample='button:neutral-outline:rest']")?.click();
    await settle();
    expect(find("[data-dms-components-inspector-empty]")).toBeNull();
    expect(find("[data-dms-components-inspector-title]")).not.toBeNull();
  });

  it("floats Health over the canvas while it is open with nothing selected, the drawer staying the inspector's (fails when Health takes the drawer, or has nowhere to open on a bare canvas)", async () => {
    await press("Escape");
    await press("Escape");
    expect(drawer()?.hasAttribute("data-dms-drawer")).toBe(true);

    find("[data-dms-mockup-health]")?.click();
    await settle();

    expect(drawer()?.hasAttribute("data-dms-drawer")).toBe(true);
    expect(find("[data-dms-components-inspector-empty]")).not.toBeNull();
    const panel = find(
      "[data-dms-components-mode] [data-dms-mockup-health-panel]",
    );
    expect(panel?.getAttribute("data-dms-floating-panel")).toBe("right");
    expect(panel?.closest("[data-dms-drawer]")).toBeNull();
  });
});
