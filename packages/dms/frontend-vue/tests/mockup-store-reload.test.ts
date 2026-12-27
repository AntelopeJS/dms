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
    stubMockupRuntime({ query: { store: "1" } });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());

    expect(viewer.iframe.getAttribute("src")).toBeTruthy();
  });

  it("comes back in Preview when it was in Preview, and in edit mode otherwise (fails when a reload drops the viewer out of Preview, or turns it on unasked)", async () => {
    stubMockupRuntime({ query: { page: "orders" } });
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

  it("comes back in edit mode when the visit opened on the Overview, though an earlier one was left in Preview (fails when the Overview passes over the kept Preview without dropping it)", async () => {
    const { route } = stubMockupRuntime({ query: { page: "orders" } });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    defined(previewToggle()).click();
    await flush();
    viewer.unmount();

    route.query = {};
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    route.query = { page: "orders" };
    await flush();
    expect(previewToggle()?.getAttribute("aria-pressed")).toBe("false");
    viewer.unmount();

    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    expect(previewToggle()?.getAttribute("aria-pressed")).toBe("false");
  });
});
