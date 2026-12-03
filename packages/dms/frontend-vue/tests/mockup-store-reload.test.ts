// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let viewer: MountedViewer;

const previewToggle = () =>
  viewer.host.querySelector<HTMLElement>("[data-dms-mockup-preview-toggle]");

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the viewer reloaded by the dev server after an install", () => {
  it("boots the frame for the module store its URL opens, with no page asked for and the Overview never drawn (fails when the frame keeps no src on the store until a page is opened)", async () => {
    stubMockupRuntime({ query: { name: "demo", store: "1" } });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());

    expect(viewer.iframe.getAttribute("src")).toBeTruthy();
  });

  it("comes back in Preview when it was in Preview, and in edit mode otherwise (fails when a reload drops the viewer out of Preview, or turns it on unasked)", async () => {
    stubMockupRuntime({ query: { name: "demo", page: "orders" } });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    expect(previewToggle()?.getAttribute("aria-pressed")).toBe("false");
    defined(previewToggle()).click();
    await flush();
    viewer.unmount();

    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    expect(previewToggle()?.getAttribute("aria-pressed")).toBe("true");
    defined(previewToggle()).click();
    await flush();
    viewer.unmount();

    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    expect(previewToggle()?.getAttribute("aria-pressed")).toBe("false");
  });
});
