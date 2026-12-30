// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MountedViewer } from "./helpers/mockup-runtime";
import {
  canvasDriver,
  openComponents,
  settle,
} from "./helpers/components-focus";

let viewer: MountedViewer;
const { find, findAll, center, select, onCanvas } = canvasDriver(() => viewer);

beforeEach(async () => {
  ({ viewer } = await openComponents());
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("Focus in a dark canvas", () => {
  const SCHEME = "[data-dms-mockup-mode-view=design] [data-dms-canvas-scheme]";
  const isDark = (element: Element | null | undefined) =>
    element?.classList.contains("dark") === true;
  const centerBox = () =>
    find("[data-dms-focus-center] [data-dms-design-surface]");

  async function goDark(): Promise<void> {
    find(SCHEME)?.click();
    await settle();
  }

  it("draws the card and the boxes of the other columns in the dark scheme and leaves the stage and the column headings in the user's preference (fails when the stage darkens with the cards, which puts light headings on a dark ground)", async () => {
    await select("block:TableView");
    await onCanvas("Enter");
    await goDark();

    const boxes = findAll("[data-dms-focus-column] [data-dms-focus-node]")
      .filter((node) => node.closest("[data-dms-focus-column='0']") === null)
      .map((node) =>
        node.matches("[data-dms-design-surface]")
          ? node
          : node.querySelector("[data-dms-design-surface]"),
      );
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.map(isDark)).toEqual(boxes.map(() => true));
    expect(
      isDark(find("[data-dms-focus-center] [data-dms-component-card-body]")),
    ).toBe(true);
    expect(isDark(find("[data-dms-focus-stage]"))).toBe(false);
    expect(find("[data-dms-focus-column] h3")?.closest(".dark")).toBeNull();
  });

  it("draws the composition and the card reached by a link in focus in the dark scheme (fails when only the cards take the scheme)", async () => {
    find('[data-dms-component-card="composition:tier-pill"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await settle();
    await goDark();
    expect(center()).toBe("composition:tier-pill");
    expect(isDark(centerBox())).toBe(true);

    find('[data-dms-focus-node="statuses"] [data-dms-component-card]')?.click();
    await settle();
    expect(center()).toBe("statuses");
    expect(isDark(centerBox())).toBe(true);
    expect(isDark(find("[data-dms-focus-stage]"))).toBe(false);
  });
});
