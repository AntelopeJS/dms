// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import uiEn from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import uiFr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import {
  OVERVIEW_OPEN_BUTTON_MIN_PERCENT,
  showsOpenButton,
} from "../layers/dms-ui/app/entries/utils/mockupOverview";
import {
  flush,
  rendered,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";

let runtime: MockupRuntime;
let viewer: MountedViewer | undefined;

function mounted(): MountedViewer {
  if (!viewer) throw new Error("No viewer is mounted");
  return viewer;
}

const { find, overview, press, camera, click, measure } =
  overviewDriver(mounted);

const HOME = { name: "demo" };
const frame = (id: string) => find(`[data-dms-mockup-overview-frame="${id}"]`);
const openButton = (id: string) =>
  find(
    `[data-dms-mockup-overview-frame="${id}"] [data-dms-mockup-overview-open]`,
  );
const shownPage = () => rendered(mounted().posted).at(-1)?.navigation?.active;

async function mountHome(): Promise<void> {
  ({ viewer, runtime } = await mountOverviewViewer(5, undefined, HOME));
  await measure();
}

async function hover(id: string): Promise<void> {
  frame(id)?.dispatchEvent(new PointerEvent("pointerenter"));
  await flush();
}

/** Zooms in with the zoom control until it reads at least `percent`. */
async function zoomInTo(percent: number): Promise<void> {
  while (Math.round(camera().zoom * 100) < percent) {
    await click("[data-dms-mockup-overview-zoom-in]");
  }
}

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

describe("the Open button's zoom threshold", () => {
  it("shows from 40% as the zoom control rounds it, and not one percent below (fails when the threshold moves, is read on the raw zoom or is inclusive the wrong way)", () => {
    expect(showsOpenButton(0.394)).toBe(false);
    expect(showsOpenButton(0.395)).toBe(true);
    expect(showsOpenButton(0.4)).toBe(true);
    expect(showsOpenButton(0.25)).toBe(false);
    expect(showsOpenButton(1)).toBe(true);
  });
});

describe("Open on a frame of the Overview", () => {
  it("shows no Open on a frame hovered or picked below 40% (fails when Open shows at every zoom)", async () => {
    await mountHome();
    expect(camera().zoom).toBeLessThan(0.395);

    await hover("p2");
    await click('[data-dms-mockup-overview-frame="p3"]');

    expect(frame("p3")?.hasAttribute("data-picked")).toBe(true);
    expect(openButton("p2")).toBeNull();
    expect(openButton("p3")).toBeNull();
  });

  it("shows Open from 40%, in the frame's bottom right corner and named by its label (fails when it shows centred or stays hidden at 40%)", async () => {
    await mountHome();
    await zoomInTo(OVERVIEW_OPEN_BUTTON_MIN_PERCENT);

    await hover("p2");

    const button = openButton("p2");
    expect(button?.textContent?.trim()).toBe("dms.mockup.overview_open_button");
    expect(button?.getAttribute("aria-label")).toBeNull();
    expect(button?.classList).toContain("dms-overview-open");
    const corner = button?.parentElement;
    expect(corner?.classList).toContain("dms-overview-open-corner");
    expect(corner?.classList).toContain("items-end");
    expect(corner?.classList).toContain("justify-end");
    expect(corner?.classList).not.toContain("place-items-center");
  });

  it("opens the page of a frame double-clicked below 40% (fails when only Open opens a page)", async () => {
    await mountHome();
    expect(camera().zoom).toBeLessThan(0.395);

    frame("p4")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await flush();
    await mounted().say({ type: "ready" });

    expect(overview()).toBeNull();
    expect(shownPage()).toBe("p4");
    expect(runtime.pushes).toEqual([{ ...HOME, page: "p4" }]);
  });

  it("opens the page of a frame focused with Enter below 40% (fails when the keyboard needs Open)", async () => {
    await mountHome();
    expect(camera().zoom).toBeLessThan(0.395);

    frame("p2")?.focus();
    await press("Enter");
    await mounted().say({ type: "ready" });

    expect(overview()).toBeNull();
    expect(shownPage()).toBe("p2");
  });

  it("is labelled Open in builder and Ouvrir le builder (fails when the label still says only Open)", () => {
    expect(uiEn.dms.mockup.overview_open_button).toBe("Open in builder");
    expect(uiFr.dms.mockup.overview_open_button).toBe("Ouvrir le builder");
  });
});
