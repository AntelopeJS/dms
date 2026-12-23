// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  overviewArrows,
  shownArrows,
} from "../layers/dms-ui/app/entries/utils/mockupOverviewArrows";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const rect = (x: number, y: number) => ({ x, y, width: 1000, height: 800 });

describe("Overview arrows", () => {
  const frames = [
    { id: "orders", rect: rect(0, 0) },
    { id: "order", rect: rect(2000, 0) },
  ];
  const ends = (arrows: ReturnType<typeof overviewArrows>) =>
    arrows.map(
      ({ from, to, kind, isTwoWay }) =>
        `${kind}${isTwoWay ? "<>" : ":"}${from}>${to}`,
    );

  it("draws one arrow for a pair of pages, solid with a head at each end when they link both ways, though the sub-page is also under its parent (fails when a pair draws an arrow per link and per parent)", () => {
    const arrows = overviewArrows(frames, [
      { id: "orders", links: ["order", "orders", "gone"] },
      { id: "order", parent: "orders", links: ["orders"] },
    ]);

    expect(ends(arrows)).toEqual(["link<>orders>order"]);
  });

  it("draws a link one way from the page that links, even when the other is its parent, and a parent alone dashed from the parent to its sub-page (fails when the direction follows the parent or the dash is lost)", () => {
    const arrows = overviewArrows(frames, [
      { id: "orders" },
      { id: "order", parent: "orders", links: ["orders"] },
    ]);
    const nested = overviewArrows(frames, [
      { id: "orders" },
      { id: "order", parent: "orders" },
    ]);

    expect(ends(arrows)).toEqual(["link:order>orders"]);
    expect(ends(nested)).toEqual(["parent:orders>order"]);
  });

  it("runs under a row between frames of one row, clear of the titles above it, and straight down to the frame right under, from the page that links first when both do (fails when an arrow leaves by the top of a row or bends on the way to the frame under it)", () => {
    const [across, down, both] = overviewArrows(
      [
        { id: "a", rect: rect(0, 0) },
        { id: "b", rect: rect(2000, 0) },
        { id: "c", rect: rect(0, 1200) },
        { id: "d", rect: rect(2000, 1200) },
      ],
      [
        { id: "a", links: ["b", "c"] },
        { id: "d", links: ["c"] },
        { id: "c", links: ["d"] },
      ],
    );

    const [start, bend, turn, end] = across?.points ?? [];
    expect(across?.points).toHaveLength(4);
    expect([start?.y, end?.y]).toEqual([800, 800]);
    expect(bend?.y).toBe(turn?.y);
    expect(bend?.y).toBeGreaterThan(800);
    expect(bend?.y).toBeLessThan(1200);
    const [out, into] = down?.points ?? [];
    expect(down?.points).toHaveLength(2);
    expect([out?.y, into?.y]).toEqual([800, 1200]);
    expect(into?.x).toBe(out?.x);
    expect(both?.from).toBe("d");
  });

  it("keeps every arrow, at rest while no page is picked, and the arrows of the page picked lit and drawn last while the others fade (fails when an arrow is hidden or a pick lights the wrong arrows)", () => {
    const arrows = overviewArrows(
      [
        { id: "a", rect: rect(0, 0) },
        { id: "b", rect: rect(2000, 0) },
        { id: "form", rect: rect(4000, 0) },
      ],
      [
        { id: "a", links: ["b", "form"] },
        { id: "b", links: ["form"] },
      ],
    );
    const shown = (picked: string | undefined) =>
      shownArrows(arrows, picked).map(
        ({ from, to, state }) => `${state}:${from}>${to}`,
      );

    expect(shown(undefined)).toEqual([
      "rest:a>b",
      "rest:a>form",
      "rest:b>form",
    ]);
    expect(shown("c")).toEqual(["faded:a>b", "faded:a>form", "faded:b>form"]);
    expect(shown("form")).toEqual(["faded:a>b", "lit:a>form", "lit:b>form"]);
    expect(shown("b")).toEqual(["faded:a>form", "lit:a>b", "lit:b>form"]);
  });
});

/** Each arrow layer the Overview in `host` draws, as `<layer>:<its arrows>`. */
const layers = (host: HTMLElement | undefined) =>
  [...(host?.querySelectorAll("[data-dms-mockup-overview-arrows]") ?? [])].map(
    (svg) =>
      `${svg.getAttribute("data-layer")}:${[
        ...svg.querySelectorAll("[data-dms-mockup-overview-arrow]"),
      ]
        .map((path) => path.getAttribute("data-dms-mockup-overview-arrow"))
        .join(",")}`,
  );
/** The pages the Overview in `host` marks as joined to the page in focus. */
const linked = (host: HTMLElement | undefined) =>
  [
    ...(host?.querySelectorAll(
      "[data-dms-mockup-overview-frame][data-linked]",
    ) ?? []),
  ].map((element) => element.getAttribute("data-dms-mockup-overview-frame"));

describe("Overview arrows in the viewer", () => {
  let viewer: MountedViewer | undefined;

  beforeEach(async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        pages: [
          mockupPage({
            id: "orders",
            title: "Orders",
            links: ["order"],
            tree: [
              {
                type: "TableView",
                options: {
                  formContainer: {
                    type: "page",
                    pages: { details: { urlSlug: "page:order" } },
                  },
                },
              },
            ],
          }),
          mockupPage({
            id: "report",
            title: "Report",
            links: ["orders"],
            paths: {},
          }),
          mockupPage({
            id: "order",
            title: "Order",
            menu: false,
            parent: "orders",
            paths: {},
          }),
        ],
      }),
    );
    viewer.host
      .querySelector<HTMLElement>('[data-dms-mockup-crumb="diagram"]')
      ?.click();
    await flush();
  });

  afterEach(() => {
    viewer?.unmount();
    viewer = undefined;
    vi.unstubAllGlobals();
  });

  const drawn = () =>
    [
      ...(viewer?.host.querySelectorAll("[data-dms-mockup-overview-arrow]") ??
        []),
    ].map(
      (path) =>
        `${path.getAttribute("data-state")}:${path.getAttribute("data-kind")}:${path.getAttribute("data-dms-mockup-overview-arrow")}`,
    );
  const frame = (id: string) =>
    viewer?.host.querySelector<HTMLElement>(
      `[data-dms-mockup-overview-frame="${id}"]`,
    );

  it("draws every arrow at rest, leaves them at rest while a page is hovered, and lights a clicked page's arrows while the others fade (fails when a hover lights arrows, an arrow is hidden at rest or a click hides one)", async () => {
    expect(drawn()).toEqual([
      "rest:link:orders>order",
      "rest:link:report>orders",
    ]);
    expect(
      viewer?.host.querySelector("[data-dms-mockup-overview-links]"),
    ).toBeNull();

    frame("order")?.dispatchEvent(new PointerEvent("pointerenter"));
    await flush();
    expect(drawn()).toEqual([
      "rest:link:orders>order",
      "rest:link:report>orders",
    ]);

    frame("order")?.dispatchEvent(new PointerEvent("pointerleave"));
    frame("report")?.click();
    await flush();
    expect(drawn()).toEqual([
      "faded:link:orders>order",
      "lit:link:report>orders",
    ]);
  });

  it("draws the quiet arrows under the frames, lights the arrows of a picked or focused page and outlines the pages they join, and goes quiet again once deselected (fails when the quiet arrows are drawn over the frames, a page's arrows stay quiet, or its linked pages are not marked)", async () => {
    const quiet = viewer?.host.querySelector('[data-layer="quiet"]');
    const orders = frame("orders");
    expect(
      quiet &&
        orders &&
        quiet.compareDocumentPosition(orders) &
          Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(layers(viewer?.host)).toEqual(["quiet:orders>order,report>orders"]);
    expect(linked(viewer?.host)).toEqual([]);

    frame("orders")?.click();
    await flush();
    expect(layers(viewer?.host)).toEqual(["lit:orders>order,report>orders"]);
    expect(linked(viewer?.host)).toEqual(["order", "report"]);

    frame("report")?.dispatchEvent(new FocusEvent("focus"));
    await flush();
    expect(layers(viewer?.host)).toEqual([
      "quiet:orders>order",
      "lit:report>orders",
    ]);
    expect(linked(viewer?.host)).toEqual(["orders"]);

    viewer?.host
      .querySelector("[data-dms-mockup-overview]")
      ?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await flush();
    expect(layers(viewer?.host)).toEqual(["quiet:orders>order,report>orders"]);
    expect(linked(viewer?.host)).toEqual([]);
  });
});
