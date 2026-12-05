// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const SPEC: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "customers",
      title: "Customers",
      tree: [
        {
          id: "loyalty",
          type: "Composition",
          options: { uses: "loyalty-banner" },
        },
        { id: "revenue", type: "KpiCard", options: { title: "Revenue" } },
      ],
    },
  ],
};

const STATE = mockupState({
  pages: [
    mockupPage({
      options: {},
      tree: [],
      paths: { "block-0": "/pages/0/tree/0", "block-1": "/pages/0/tree/1" },
    }),
  ],
});

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function typeBuiltBy(name: string): Promise<void> {
  const input = find("[data-dms-mockup-built-by-input]");
  if (!(input instanceof HTMLInputElement)) throw new Error("no input");
  input.value = name;
  input.dispatchEvent(new Event("input"));
  input.dispatchEvent(new Event("change"));
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
}

beforeEach(async () => {
  runtime = stubMockupRuntime({ spec: structuredClone(SPEC) });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("A Composition built by a custom component", () => {
  it("links the selected Composition to the component typed, says so, and clears the link when emptied, keeping its other options (fails when the editor cannot set the link)", async () => {
    await viewer.say({ type: "select", path: "block-0" });
    await typeBuiltBy("ShopLoyaltyBanner");

    expect(runtime.file.spec.pages[0].tree[0].options).toEqual({
      uses: "loyalty-banner",
      builtBy: { component: "ShopLoyaltyBanner" },
    });
    expect(find("[data-dms-mockup-built-by-line]")?.textContent).toContain(
      "ShopLoyaltyBanner",
    );

    await typeBuiltBy("");

    expect(runtime.file.spec.pages[0].tree[0].options).toEqual({
      uses: "loyalty-banner",
    });
    expect(find("[data-dms-mockup-built-by-line]")).toBeNull();
  });

  it("writes no name a frontend layer could not register, and offers no link on a block the builder writes (fails when a bad name reaches the spec)", async () => {
    await viewer.say({ type: "select", path: "block-0" });
    await typeBuiltBy("../Banner");

    expect(runtime.file.spec).toEqual(SPEC);
    expect(find("[data-dms-mockup-built-by-error]")).not.toBeNull();

    await viewer.say({ type: "select", path: "block-1" });
    expect(find("[data-dms-mockup-built-by-input]")).toBeNull();
  });
});
