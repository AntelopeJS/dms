// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { pageLayoutType } from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import enGB from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import frFR from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer, overviewPages } from "./helpers/mockup-overview";

let viewer: MountedViewer | undefined;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

/** The layout label beside each page title, keyed by the value of its row's `attribute`. */
function labels(attribute: string) {
  return Object.fromEntries(
    [...(viewer?.host.querySelectorAll(`[${attribute}]`) ?? [])].map(
      (row): [string, string | undefined] => [
        row.getAttribute(attribute) ?? "",
        row.querySelector("[data-dms-mockup-page-layout]")?.textContent?.trim(),
      ],
    ),
  );
}

describe("the layout a page names", () => {
  it("is the name the spec writes, alone or as the type of { type, options }, and default when the page names none (fails when the string form, the object form or an absent layout is misread)", () => {
    expect(pageLayoutType("empty")).toBe("empty");
    expect(pageLayoutType({ type: "settings" })).toBe("settings");
    expect(
      pageLayoutType({ type: "form-page", options: { hideHeader: true } }),
    ).toBe("form-page");
    expect(pageLayoutType(undefined)).toBe("default");
  });

  it("is nothing for a layout the pages do not take (fails when an invalid layout is shown as one the page is drawn in)", () => {
    expect(pageLayoutType("sidebar")).toBeUndefined();
    expect(pageLayoutType({ type: "sidebar" })).toBeUndefined();
    expect(pageLayoutType(null)).toBeUndefined();
  });

  it("reads Layout and the name in every language the viewer speaks (fails when a locale lacks the label or drops the name)", () => {
    expect(enGB.dms.mockup.page_layout).toBe("(Layout: {type})");
    expect(frFR.dms.mockup.page_layout).toBe("(Layout : {type})");
  });
});

describe("the layout beside a page's title", () => {
  it("names each frame's layout on the Overview, default for a page with none and for a custom page's own (fails when a frame's title omits its layout or shows another page's)", async () => {
    const layouts: Partial<MockupPageState>[] = [
      {},
      { layout: { type: "empty" } },
      { layout: { type: "form-page", options: { hideHeader: true } } },
      { layout: { type: "settings" }, custom: true },
    ];
    const pages = overviewPages(4).map((page, index) => ({
      ...page,
      ...layouts[index],
    }));
    ({ viewer } = await mountOverviewViewer(4, [], { name: "demo" }, pages));
    await flush();

    expect(labels("data-dms-mockup-overview-frame")).toEqual({
      p1: "dms.mockup.page_layout default",
      p2: "dms.mockup.page_layout empty",
      p3: "dms.mockup.page_layout form-page",
      p4: "dms.mockup.page_layout settings",
    });
    expect(
      viewer.host.querySelector(
        '[data-dms-mockup-overview-frame="p2"] [data-dms-mockup-overview-title]',
      )?.textContent,
    ).not.toContain("empty");
  });

  it("names each page's layout in the Edit page list, as the spec writes it, sub-pages included (fails when a row omits it or misreads the string form)", async () => {
    stubMockupRuntime({
      spec: {
        version: 1,
        pages: [
          { id: "orders", title: "Orders", tree: [] },
          {
            id: "order",
            title: "Order",
            menu: false,
            parent: "orders",
            route: ":id",
            layout: "form-page",
            tree: [],
          },
          {
            id: "login",
            title: "Login",
            layout: { type: "empty", options: { hideFooter: true } },
            tree: [],
          },
        ],
      },
    });
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        pages: [
          mockupPage({ id: "orders", title: "Orders", paths: {} }),
          mockupPage({ id: "login", title: "Login", paths: {} }),
        ],
      }),
    );
    await viewer.say({ type: "ready" });
    viewer.host
      .querySelector<HTMLElement>('[data-dms-mockup-panel-tab="pages"]')
      ?.click();
    await flush();

    expect(labels("data-dms-mockup-page-row")).toEqual({
      orders: "dms.mockup.page_layout default",
      order: "dms.mockup.page_layout form-page",
      login: "dms.mockup.page_layout empty",
    });
  });
});
