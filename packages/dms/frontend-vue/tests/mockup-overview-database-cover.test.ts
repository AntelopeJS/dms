// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import {
  DATABASE_SEGMENT,
  ENTITIES,
  PAGES_SEGMENT,
} from "./helpers/mockup-database";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";
import {
  flush,
  mockupState,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { flushLoaded } from "./helpers/mockup-viewer-parts";

let viewer: MountedViewer;

const driver = overviewDriver(() => viewer);
const { find, findAll } = driver;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

async function click(selector: string): Promise<void> {
  defined(find(selector)).click();
  await flush();
}

const liveFrames = () => findAll("[data-dms-mockup-overview-preview]").length;

describe("the Overview's live frames under the DB explorer", () => {
  it("unloads every live frame while the explorer covers the canvas, then boots them again one at a time on the same camera (fails when the frames stay loaded under the explorer, all boot at once on the way back, or the camera moves)", async () => {
    ({ viewer } = await mountOverviewViewer(3, [], { name: "demo" }));
    await viewer.publish(
      "state",
      mockupState({ pages: overviewPages(3), entities: ENTITIES }),
    );
    await driver.measure();
    await driver.bootLive();
    const shown = liveFrames();
    const camera = driver.camera();
    expect(shown).toBeGreaterThan(1);

    await click(DATABASE_SEGMENT);
    await flushLoaded();
    expect(find("[data-dms-mockup-database]")).not.toBeNull();
    expect(liveFrames()).toBe(0);

    await click(PAGES_SEGMENT);
    expect(liveFrames()).toBe(1);
    await driver.bootLive();
    expect(liveFrames()).toBe(shown);
    expect(driver.camera()).toEqual(camera);
  });
});
