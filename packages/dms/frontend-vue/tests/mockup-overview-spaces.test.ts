// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import {
  flush,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { openSearch } from "./helpers/mockup-search-pick";

const CONTROL = "[data-dms-mockup-overview-spaces]";

const SPACES = [
  { id: "counter", title: "Counter" },
  { id: "handheld", title: "Handheld" },
];

/**
 * Five pages over two spaces: p1, p2 and p4 at the counter, p3 and p5 on the
 * handheld. p1 links to p3 across spaces, p3 to p5 within one. The sales
 * section holds counter pages only, store handheld pages only.
 */
function spacedState(spaces = SPACES): MockupState {
  const spaceOf = ["counter", "counter", "handheld", "counter", "handheld"];
  const sectionOf = ["sales", "sales", "store", "sales", "store"];
  const linksOf = [["p3"], [], ["p5"], [], []];
  return mockupState({
    ...(spaces.length > 0 && { spaces }),
    categories: [
      { id: "sales", title: "Sales" },
      { id: "store", title: "Store" },
    ],
    pages: overviewPages(5).map((page, index) => ({
      ...page,
      links: linksOf[index],
      category: sectionOf[index],
      ...(spaces.length > 0 && { space: spaceOf[index] }),
    })),
  });
}

describe("the Space control of the Overview", () => {
  let viewer: MountedViewer;
  let runtime: MockupRuntime;
  const driver = overviewDriver(() => viewer);
  const { find, findAll, frameIds, isInView } = driver;

  afterEach(() => {
    viewer.unmount();
    vi.unstubAllGlobals();
  });

  async function mount(state: MockupState): Promise<void> {
    ({ viewer, runtime } = await mountOverviewViewer(5));
    await viewer.publish("state", state);
    await driver.openOverview();
  }

  const segment = (label: string) =>
    findAll(`${CONTROL} [role="radio"]`).find(
      (button) => button.textContent?.trim() === label,
    );
  const choose = async (label: string) => {
    segment(label)?.click();
    await flush();
  };
  const sections = () =>
    findAll("[data-dms-mockup-overview-section]").map((section) =>
      section.getAttribute("data-dms-mockup-overview-section"),
    );
  const arrows = () =>
    findAll("[data-dms-mockup-overview-arrow]").map(
      (path) => path.getAttribute("data-dms-mockup-overview-arrow") ?? "",
    );

  it("lists every space after All, and shows for no mockup of one space or none (fails when it shows with nothing to choose)", async () => {
    await mount(spacedState());
    expect(
      findAll(`${CONTROL} [role="radio"]`).map((radio) =>
        radio.textContent?.trim(),
      ),
    ).toEqual(["dms.mockup.overview_space_all", "Counter", "Handheld"]);

    await viewer.publish("state", spacedState([SPACES[0]]));
    await flush();
    expect(find(CONTROL)).toBeNull();

    await viewer.publish("state", spacedState([]));
    await flush();
    expect(find(CONTROL)).toBeNull();
    expect(frameIds()).toHaveLength(5);
  });

  it("lays out the pages of the space chosen alone, under their sections, drops the arrows to the other space, fits them and names the space in the URL (fails when a page, a section or an arrow of the other space stays, or the camera stays put)", async () => {
    await mount(spacedState());
    expect(arrows().sort((a, b) => a.localeCompare(b))).toEqual([
      "p1>p3",
      "p3>p5",
    ]);
    await driver.wheel({ deltaX: 4000, deltaY: 3000 });

    await choose("Handheld");

    expect(frameIds()).toEqual(["p3", "p5"]);
    expect(sections()).toEqual(["store"]);
    expect(arrows()).toEqual(["p3>p5"]);
    for (const id of ["p3", "p5"]) expect(isInView(id)).toBe(true);
    expect(runtime.route.query.space).toBe("handheld");

    await choose("Counter");
    expect(frameIds()).toEqual(["p1", "p2", "p4"]);
    expect(sections()).toEqual(["sales"]);
    expect(arrows()).toEqual([]);
  });

  it("searches the pages of the space chosen alone, and every page again with All (fails when the search lists a page of the other space)", async () => {
    await mount(spacedState());
    const rows = async () => {
      const field = await openSearch(viewer.host);
      field.value = "Page";
      field.dispatchEvent(new Event("input"));
      await flush();
      const found = findAll("[data-dms-mockup-search-row]").map((row) =>
        row.getAttribute("data-dms-mockup-search-row"),
      );
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await flush();
      return found;
    };

    await choose("Handheld");
    expect(await rows()).toEqual(["Page 3", "Page 5"]);

    await choose("dms.mockup.overview_space_all");
    expect(await rows()).toEqual([
      "Page 1",
      "Page 2",
      "Page 3",
      "Page 4",
      "Page 5",
    ]);
  });

  it("brings every page back with All, and opens on the space the URL names (fails when a page stays hidden or a reload loses the space)", async () => {
    await mount(spacedState());
    await choose("Handheld");

    await choose("dms.mockup.overview_space_all");
    expect(frameIds()).toHaveLength(5);
    expect(runtime.route.query.space).toBeUndefined();

    viewer.unmount();
    ({ viewer, runtime } = await mountOverviewViewer(5, [], {
      space: "counter",
    }));
    await viewer.publish("state", spacedState());
    await driver.openOverview();
    expect(frameIds()).toEqual(["p1", "p2", "p4"]);
  });
});
