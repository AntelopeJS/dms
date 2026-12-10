// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { previewPageLayout } from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  previewFrameOf,
  type PreviewCustomLayout,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { mockupPageRender } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import {
  mountLayout,
  NAVIGATION,
  previewHost,
  setUpPreview,
  tearDownPreview,
  unmountPreview,
} from "./helpers/preview-layout-runtime";

beforeEach(setUpPreview);
afterEach(tearDownPreview);

/** A layout the spec declares: a header, an aside at the start and a footer, around a page without the dashboard. */
const KIOSK: PreviewCustomLayout = {
  type: "custom",
  id: "kiosk",
  title: "Kiosk",
  dashboard: false,
  header: { html: "<p>Store 12</p>", css: "p{margin:0}", height: 64 },
  aside: { html: "<p>Help</p>", height: 480, width: 240, side: "start" },
  footer: { html: "<p>Call us</p>", height: 48 },
};

async function settle(): Promise<void> {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
}

function framed(selector: string): HTMLIFrameElement | null {
  return previewHost().querySelector(`${selector} iframe`);
}

function follows(first: Element | null, second: Element | null): boolean {
  if (!first || !second) return false;
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

describe("the frame a custom layout draws", () => {
  it("keeps the dashboard and its page header when the layout says so, and leaves them out, with the logo and the footer, when it does not (fails when a custom layout is drawn as DefaultLayout or as EmptyLayout)", () => {
    const withDashboard = previewFrameOf({ ...KIOSK, dashboard: true });
    expect(withDashboard).toMatchObject({
      dashboard: true,
      header: true,
      fullWidth: true,
      settings: false,
      fillHeight: false,
      brand: false,
      footer: false,
    });
    expect(previewFrameOf(KIOSK)).toMatchObject({
      dashboard: false,
      header: false,
      fullWidth: true,
      brand: false,
      footer: false,
    });
  });

  it("carries the layout's sketches, and none for a region it lacks or a layout of the DMS (fails when an absent region is drawn empty)", () => {
    expect(previewFrameOf(KIOSK).custom).toEqual({
      header: KIOSK.header,
      aside: KIOSK.aside,
      footer: KIOSK.footer,
    });
    const bare = previewFrameOf({
      type: "custom",
      id: "bare",
      title: "Bare",
      dashboard: true,
      footer: { html: "", height: 48 },
    });
    expect(bare.custom).toEqual({ footer: { html: "", height: 48 } });
    expect(bare.custom).not.toHaveProperty("header");
    expect(previewFrameOf({ type: "empty" })).not.toHaveProperty("custom");
    expect(previewFrameOf(undefined)).not.toHaveProperty("custom");
  });
});

describe("the custom layout a render carries", () => {
  const render = (pageLayout: JsonValue) =>
    parsePreviewMessage({
      channel: PREVIEW_CHANNEL,
      type: "render",
      tree: [],
      pageLayout,
    });
  const KIOSK_AS_SENT = {
    type: "custom",
    id: "kiosk",
    title: "Kiosk",
    dashboard: false,
    header: { html: "<p>h</p>", height: 64 },
    aside: { html: "<p>a</p>", height: 480, width: 240, side: "end" },
    footer: { html: "<p>f</p>", css: "p{}", height: 48 },
  } satisfies Record<string, JsonValue>;
  const kiosk = (
    change: Record<string, JsonValue> = {},
    omit: string[] = [],
  ): JsonValue =>
    Object.fromEntries(
      Object.entries({ ...KIOSK_AS_SENT, ...change }).filter(
        ([field]) => !omit.includes(field),
      ),
    );

  it("is read with each region a sketch (fails when the guard refuses a layout the server sends)", () => {
    expect(render(kiosk())).toBeDefined();
    expect(render(kiosk({}, ["aside", "footer"]))).toBeDefined();
  });

  it("is refused for any field of it that is malformed, nested ones included (fails when the guard checks the type and skips the regions)", () => {
    const malformed: Record<string, JsonValue>[] = [
      { id: 3 },
      { title: 3 },
      { dashboard: "no" },
      { header: { height: 64 } },
      { header: { html: "<p>h</p>", height: "tall" } },
      { header: { html: "<p>h</p>", css: 3, height: 64 } },
      { aside: { html: "<p>a</p>", height: 480, side: "end" } },
      { aside: { html: "<p>a</p>", height: 480, width: "wide", side: "end" } },
      { aside: { html: "<p>a</p>", height: 480, width: 240, side: "top" } },
      { footer: "<p>f</p>" },
    ];
    for (const change of malformed) {
      expect(render(kiosk(change)), JSON.stringify(change)).toBeUndefined();
    }
  });

  it("is read from the mockup state, and the page with a broken region refuses the state (fails when the state guard accepts a bare reference)", () => {
    const state = (layout: JsonValue) => ({
      name: "shop",
      revision: 1,
      issues: [],
      pages: [
        {
          id: "counter",
          title: "Counter",
          place: { kind: "app" },
          options: {},
          tree: [],
          paths: {},
          links: [],
          layout,
        },
      ],
    });
    expect(parseMockupState(state(kiosk()))?.pages[0]?.layout).toMatchObject({
      type: "custom",
      id: "kiosk",
    });
    expect(parseMockupState(state({ type: "custom", id: "kiosk" }))).toBe(
      undefined,
    );
    expect(parseMockupState(state(kiosk({ header: { html: 3 } })))).toBe(
      undefined,
    );
  });

  it("is sent with the page that names it, regions and all (fails when the viewer sends the layout's id alone)", () => {
    const page = {
      id: "counter",
      title: "Counter",
      place: { kind: "app" as const },
      options: {},
      tree: [],
      paths: {},
      layout: KIOSK,
    };
    expect(mockupPageRender(page, [], NAVIGATION, "light").pageLayout).toEqual(
      KIOSK,
    );
  });
});

describe("a page drawn in a custom layout", () => {
  it("draws the header above the page, the aside on its side at its width, and the footer under it, each as a sketch of its own markup (fails when a region is missing, on the wrong side or the wrong width)", async () => {
    await mountLayout(KIOSK, NAVIGATION);
    await settle();
    const page = previewHost().querySelector("[data-page]");
    const header = previewHost().querySelector(
      "[data-dms-preview-layout-header]",
    );
    const aside = previewHost().querySelector<HTMLElement>(
      "[data-dms-preview-layout-aside]",
    );
    const footer = previewHost().querySelector(
      "[data-dms-preview-layout-footer]",
    );

    expect(follows(header, page)).toBe(true);
    expect(follows(aside, page)).toBe(true);
    expect(follows(page, footer)).toBe(true);
    expect(aside?.style.width).toBe("240px");
    expect(framed("[data-dms-preview-layout-header]")?.srcdoc).toContain(
      "Store 12",
    );
    expect(framed("[data-dms-preview-layout-aside]")?.srcdoc).toContain("Help");
    expect(framed("[data-dms-preview-layout-aside]")?.style.height).toBe(
      "480px",
    );
    expect(framed("[data-dms-preview-layout-footer]")?.srcdoc).toContain(
      "Call us",
    );
  });

  it("draws an aside at the end of the page after it (fails when both sides draw the aside first)", async () => {
    await mountLayout({
      ...KIOSK,
      aside: {
        ...KIOSK.aside,
        html: "<p>Help</p>",
        height: 480,
        width: 200,
        side: "end",
      },
    });
    expect(
      follows(
        previewHost().querySelector("[data-page]"),
        previewHost().querySelector("[data-dms-preview-layout-aside]"),
      ),
    ).toBe(true);
  });

  it("draws the full-screen stage of EmptyLayout when the layout leaves the dashboard out, and the dashboard's own when it keeps it (fails when the layout's `dashboard` is ignored)", async () => {
    await mountLayout({ ...KIOSK, dashboard: true });
    expect(previewHost().querySelector("[data-dms-preview-brand]")).toBeNull();
    expect(
      previewHost().querySelector("[data-dms-preview-layout-header]"),
    ).not.toBeNull();
    unmountPreview();

    await mountLayout(KIOSK);
    expect(
      previewHost().querySelector("[data-dms-preview-brand]"),
    ).not.toBeNull();
    expect(
      previewHost().querySelector("[data-dms-preview-stage]")?.className,
    ).toContain("bg-muted");
    expect(previewHost().querySelector("footer")).toBeNull();
    expect(previewHost().querySelector("[data-page]")).not.toBeNull();
  });

  it("draws only the regions the layout has, and none around a page of the DMS's layouts", async () => {
    await mountLayout({
      type: "custom",
      id: "footer-only",
      title: "Footer only",
      dashboard: true,
      footer: { html: "<p>f</p>", height: 48 },
    });
    expect(
      previewHost().querySelector("[data-dms-preview-layout-header]"),
    ).toBeNull();
    expect(
      previewHost().querySelector("[data-dms-preview-layout-aside]"),
    ).toBeNull();
    expect(
      previewHost().querySelector("[data-dms-preview-layout-footer]"),
    ).not.toBeNull();
    unmountPreview();

    await mountLayout({ type: "form-page" });
    expect(
      previewHost().querySelector("[data-dms-preview-layout-header]"),
    ).toBeNull();
    expect(
      previewHost().querySelector("[data-dms-preview-layout-footer]"),
    ).toBeNull();
  });

  it("keeps the page mounted as its layout turns custom, gains an aside, loses the dashboard and turns back (fails when a custom layout draws its own slot)", async () => {
    await mountLayout();
    const page = previewHost().querySelector("[data-page]");
    for (const layout of [
      { ...KIOSK, dashboard: true, aside: undefined },
      KIOSK,
      {
        ...KIOSK,
        aside: {
          ...KIOSK.aside,
          html: "",
          height: 480,
          width: 200,
          side: "end" as const,
        },
      },
      { type: "settings" as const },
      undefined,
    ]) {
      previewPageLayout.value = layout;
      await nextTick();
      expect(previewHost().querySelector("[data-page]")).toBe(page);
    }
  });
});
