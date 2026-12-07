// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  flush,
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let viewer: MountedViewer;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

it("marks the editor, and each dialog it opens outside its root, as chrome, which the layout's heading rule keeps on the body font (fails when an editor heading or a dialog is left unmarked and takes the project's heading font)", async () => {
  stubMockupRuntime({ spec: mockupSpec() });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });

  const headings = [...viewer.host.querySelectorAll<HTMLElement>("h1, h2, h3")];
  expect(viewer.host.querySelector("[data-dms-mockup-viewer]")).not.toBeNull();
  expect(
    headings.filter((heading) => heading.closest("[data-dms-chrome]") === null),
  ).toEqual([]);
  expect(
    viewer.host
      .querySelector("[data-dms-mockup-viewer]")
      ?.closest("[data-dms-chrome]"),
  ).not.toBeNull();

  document.body.dispatchEvent(
    new KeyboardEvent("keydown", { key: "?", shiftKey: true, bubbles: true }),
  );
  await flush();
  const dialog = viewer.host.querySelector<HTMLElement>('[role="dialog"]');
  expect(dialog).not.toBeNull();
  expect(dialog?.hasAttribute("data-dms-chrome")).toBe(true);
});
