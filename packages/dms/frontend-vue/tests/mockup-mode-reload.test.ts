// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
} from "./helpers/mockup-runtime";

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a viewer opened on a URL that names a mode", () => {
  it("draws the Components mode on the card and the variant the URL names, as after a reload (fails when a reload reopens Pages)", async () => {
    stubMockupRuntime({
      design: fakeDesign(),
      query: {
        name: "demo",
        page: "orders",
        mode: "components",
        component: "buttons/button:neutral-outline",
      },
    });
    const viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN });
    await viewer.publish("state", mockupState());
    for (let round = 0; round < 5; round += 1) await flush();

    const view = viewer.host.querySelector<HTMLElement>(
      '[data-dms-mockup-mode-view="components"]',
    );
    expect(view?.style.display).not.toBe("none");
    expect(
      viewer.host
        .querySelector("[data-dms-component-card][data-selected]")
        ?.getAttribute("data-dms-component-card"),
    ).toBe("buttons");
    expect(
      viewer.host
        .querySelector("[data-dms-workshop-row][aria-current]")
        ?.getAttribute("data-dms-workshop-row"),
    ).toBe("button:neutral-outline");
    viewer.unmount();
  });
});
