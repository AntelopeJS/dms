// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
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

describe("the Problems heading of the menu", () => {
  it("draws the Problems heading as the approved menu does: its name in 11px (text-2xs) sans-serif as written, and the count as a pill in the error colour on the right (fails when the heading keeps the uppercase mono eyebrow, or the count is a muted grey pill)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    const warning = {
      path: "/pages/0/tree/0/options/to",
      message: 'KpiCard does not know the key "to"',
      title: 'KpiCard does not know the key "to"',
      hint: "Remove the key",
    };
    await viewer.publish(
      "state",
      mockupState({
        issues: [
          {
            path: "",
            message: "Unreadable JSON",
            title: "The spec is not valid JSON",
            hint: "Fix the syntax of the file",
          },
        ],
        warnings: [warning, { ...warning, path: "/pages/1" }],
      }),
    );

    const heading = viewer.host.querySelector("[data-menu-label-class]");
    const badge = viewer.host.querySelector("[data-dms-mockup-problems-badge]");

    expect(heading?.getAttribute("data-menu-label-class")?.split(" ")).toEqual(
      expect.arrayContaining([
        "text-2xs",
        "font-sans",
        "normal-case",
        "gap-0",
      ]),
    );
    expect(heading?.getAttribute("data-menu-label-class")).not.toMatch(
      /uppercase|font-mono|font-semibold/,
    );
    expect(badge?.textContent?.trim()).toBe(
      "dms.mockup.problems_errors 1 · dms.mockup.problems_warnings 2",
    );
    expect(badge?.classList.contains("rounded-full")).toBe(true);
    expect(badge?.classList.contains("text-error")).toBe(true);
    expect(badge?.classList.contains("text-2xs")).toBe(true);
    expect(badge?.parentElement?.firstElementChild?.textContent).toBe(
      "dms.mockup.problems",
    );
  });
});
