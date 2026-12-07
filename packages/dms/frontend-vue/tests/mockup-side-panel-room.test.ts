// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createViewerApp,
  flush,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { isInSidePanelRoom } from "./helpers/side-rail";
import { registerSidePanel } from "../layers/dms-ui/app/composables/useAppSidePanels";
import { useSidePanel } from "../layers/dms-ui/app/composables/useSidePanel";

const TOP_BAR_BOTTOM = 52;

let viewer: MountedViewer | undefined;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  document.documentElement.removeAttribute("style");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const rootStyle = (variable: string) =>
  document.documentElement.style.getPropertyValue(variable);

/** Lets the head write its debounced entries to `<html>`. */
const settleHead = () => new Promise((resolve) => setTimeout(resolve));

describe("the assistant's panel on /mockup", () => {
  it("docks under the top bar, which keeps the full width, and the viewer below it keeps the panel's room (fails when the whole viewer shrinks, top bar included, or the panel starts at the top of the window)", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        return this.matches("[data-dms-mockup-viewer] > header")
          ? new DOMRect(0, 0, 1200, TOP_BAR_BOTTOM)
          : new DOMRect();
      },
    );
    stubMockupRuntime();
    registerSidePanel({ id: "assistant", component: "AssistantPanel" });
    useSidePanel("assistant").open();
    viewer = await mountViewer({}, { inLayout: true });
    await settleHead();
    const { host } = viewer;

    const topBar = host.querySelector("[data-dms-mockup-viewer] > header");
    expect(topBar).not.toBeNull();
    expect(isInSidePanelRoom(topBar)).toBe(false);
    expect(
      isInSidePanelRoom(host.querySelector("[data-dms-mockup-canvas]")),
    ).toBe(true);
    expect(
      host
        .querySelector<HTMLElement>("[data-group]")
        ?.style.getPropertyValue("--dms-side-panel-width"),
    ).toBe("440px");
    expect(rootStyle("--dms-side-panel-top")).toBe(`${TOP_BAR_BOTTOM}px`);
  });

  it("keeps the panel's room beside the list of mockups too, and starts the panel at the top of the window there, with no top bar above it (fails when the list runs under the panel or the panel leaves a gap at the top)", async () => {
    stubMockupRuntime({ query: {} });
    const host = document.createElement("div");
    document.body.append(host);
    const app = await createViewerApp({}, { inLayout: true });
    app.mount(host);
    await flush();
    await settleHead();

    expect(
      isInSidePanelRoom(host.querySelector("[data-dms-mockup-index]")),
    ).toBe(true);
    expect(rootStyle("--dms-side-panel-top")).toBe("0px");
    app.unmount();
    host.remove();
  });
});
