// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const KPI: MockupBlockType = {
  type: "KpiCard",
  componentName: "dms-kpi-card",
  meta: { name: "KPI card", group: "visualization" },
  config: {
    title: { type: "string", ui: { label: "Title", group: "content" } },
  },
  defaults: {},
};

const SPEC: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "orders",
      title: "Orders",
      tree: [{ id: "revenue", type: "KpiCard", options: { title: "Revenue" } }],
    },
  ],
};

const STATE = mockupState({
  pages: [
    mockupPage({
      options: {},
      tree: [],
      paths: { "block-0": "/pages/0/tree/0" },
    }),
  ],
});

let viewer: MountedViewer;

const title = () =>
  viewer.host.querySelector<HTMLElement>("[data-dms-mockup-inspector-title]");

beforeEach(async () => {
  stubMockupRuntime({ spec: SPEC, blocks: [KPI] });
  viewer = await mountViewer();
  viewer.stream.emit("open", {});
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the inspector's header", () => {
  it("names the open page with nothing selected, and the block with its trail once one is, in the one header (fails when the header keeps the fixed word Inspector, or a second block header stays under it)", async () => {
    expect(title()?.textContent?.trim()).toBe("Orders");
    expect(
      viewer.host.querySelectorAll("[data-dms-mockup-inspector-title]"),
    ).toHaveLength(1);

    await viewer.say({ type: "select", path: "block-0" });

    expect(title()?.textContent?.trim()).toBe("KPI card");
    expect(
      viewer.host.querySelectorAll("[data-dms-mockup-inspector] h2"),
    ).toHaveLength(1);
    expect(title()?.parentElement?.querySelector("p")?.textContent).toBe(
      "Orders › revenue",
    );

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flush();

    expect(title()?.textContent?.trim()).toBe("Orders");
  });

  it("leaves the page inspector without a title of its own (fails when the page's settings repeat 'Page · title' under the header)", () => {
    const settings = viewer.host.querySelector(
      "[data-dms-mockup-page-inspector]",
    );
    expect(settings).not.toBeNull();
    expect(settings?.querySelector("h2")).toBeNull();
  });
});
