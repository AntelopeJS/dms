// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  all,
  click,
  DATABASE_SEGMENT,
  DATA_VIEW,
  DIAGRAM_VIEW,
  diagramReady,
  diagramView,
  ENTITIES,
  find,
  mount,
  openExplorer,
  PAGES_SEGMENT,
  unmount,
} from "./helpers/mockup-database";

/** The viewer's toolbar, the only one the explorer's diagram has. */
const VIEWER_TOOLBAR = "[data-dms-mockup-zoom-scope]";
const TOOLBARS = "[data-dms-canvas-toolbar]";
const ZOOM_IN = "[data-dms-canvas-zoom-in]";

afterEach(unmount);

describe("the toolbar over the DB explorer", () => {
  it("draws the viewer's one toolbar over the explorer's diagram, scoped to the database, and none over its Data view (fails when the diagram draws a toolbar of its own, or the viewer's toolbar stays over the data)", async () => {
    await mount({ entities: ENTITIES });
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).not.toBe(
      "database",
    );

    await click(DATABASE_SEGMENT);
    await diagramReady();
    expect(all(VIEWER_TOOLBAR)).toHaveLength(1);
    expect(all(TOOLBARS)).toHaveLength(1);
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).toBe("database");
    expect(find("[data-dms-canvas-fit]")?.getAttribute("aria-label")).toBe(
      "dms.mockup.database_fit",
    );

    await click(DATA_VIEW);
    expect(find(VIEWER_TOOLBAR)).toBeNull();
    expect(find(TOOLBARS)).toBeNull();

    await click(DIAGRAM_VIEW);
    await diagramReady();
    expect(all(TOOLBARS)).toHaveLength(1);
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).toBe("database");

    await click(PAGES_SEGMENT);
    expect(all(TOOLBARS)).toHaveLength(1);
    expect(find(VIEWER_TOOLBAR)?.dataset.dmsMockupZoomScope).not.toBe(
      "database",
    );
  });

  it("zooms the diagram's own viewport with the toolbar's buttons (fails when the buttons keep driving the page's camera under the explorer)", async () => {
    await openExplorer({ entities: ENTITIES });
    const before = diagramView();

    await click(ZOOM_IN);

    expect(diagramView().zoom).toBeGreaterThan(before.zoom);
  });
});
