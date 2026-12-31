// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockupPage, type MountedViewer } from "./helpers/mockup-runtime";
import {
  LAYOUT,
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
  VIEWPORT,
} from "./helpers/mockup-overview";
import { stubObjectUrls } from "./helpers/object-urls";

let viewer: MountedViewer;

const urls = stubObjectUrls();

const { find, openOverview, camera, click, bootLive, drawFrom, answerCapture } =
  overviewDriver(() => viewer);

afterEach(() => {
  viewer.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Three pages, the first with an empty list and a refusal as its states. */
function pagesWithStates() {
  const [first, ...others] = overviewPages(3);
  const state = (name: string, title: string) => ({
    name,
    title,
    tree: [{ type: "KpiCard", options: { title } }],
    paths: { "block-0": "/pages/0/tree/0" },
  });
  return [
    mockupPage({
      ...first,
      states: [
        state("empty", "No order yet"),
        state("refused", "Payment refused"),
      ],
    }),
    ...others,
  ];
}

/** Lays the tray out over the bottom of the viewport, as the browser draws it; every other element keeps the empty box jsdom gives it. */
function layOutTray(): void {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return this.matches("[data-dms-mockup-overview-states-tray]")
        ? new DOMRect(0, VIEWPORT.height - 300, 832, 300)
        : new DOMRect();
    },
  );
}

describe("the states of a page on the Overview", () => {
  it("unfolds the pictures of a page's states under it and leaves the camera where it was (fails when the badge or the tray counts as something floating over the canvas, which refits the fitted camera as a state's picture is drawn)", async () => {
    ({ viewer } = await mountOverviewViewer(
      3,
      [],
      { page: "p1" },
      pagesWithStates(),
    ));
    layOutTray();
    await openOverview();
    const fitted = camera();

    await click('[data-dms-mockup-overview-states="p1"]');
    await bootLive();
    await drawFrom("p1~empty", LAYOUT);
    await answerCapture(
      "p1~empty",
      new Blob(["empty"], { type: "image/webp" }),
    );

    expect(camera()).toEqual(fitted);
    expect(
      find(
        '[data-dms-mockup-overview-states-tray] [data-dms-mockup-overview-state="empty"] img',
      )?.getAttribute("src"),
    ).toBe(urls.created.at(-1)?.url);
    expect(
      find("[data-dms-mockup-overview-states-tray]")?.textContent,
    ).toContain("Payment refused");
  });
});
