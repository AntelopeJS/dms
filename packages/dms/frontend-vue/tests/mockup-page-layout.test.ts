// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, nextTick, ref } from "vue";
import appConfig from "../layers/dms-layout/app/app.config";
import {
  previewPadding,
  previewPageLayout,
} from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  previewFrameOf,
  type PreviewPageLayout,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { mockupPageRender } from "../layers/dms-ui/app/entries/utils/mockupFrame";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import {
  mountInPreview,
  mountLayout,
  mountPreview,
  NAVIGATION,
  previewHost,
  setUpPreview,
  tearDownPreview,
  unmountPreview,
} from "./helpers/preview-layout-runtime";

beforeEach(setUpPreview);
afterEach(tearDownPreview);

describe("the frame a page's layout draws", () => {
  it("is the dashboard frame, header and full width, without a layout or with DefaultLayout's", () => {
    const dashboard = {
      dashboard: true,
      header: true,
      fullWidth: true,
      settings: false,
      fillHeight: false,
      brand: false,
      footer: false,
    };
    expect(previewFrameOf(undefined)).toEqual(dashboard);
    expect(previewFrameOf({ type: "default" })).toEqual(dashboard);
  });

  it("keeps a form page and a settings page in a column, beside the settings navigation for the latter", () => {
    expect(previewFrameOf({ type: "form-page" })).toMatchObject({
      dashboard: true,
      fullWidth: false,
      settings: false,
    });
    expect(previewFrameOf({ type: "settings" })).toMatchObject({
      dashboard: true,
      fullWidth: false,
      settings: true,
    });
  });

  it("has no sidebar, top bar or page header in the empty layout, and its logo and footer unless the options leave them out", () => {
    expect(previewFrameOf({ type: "empty" })).toMatchObject({
      dashboard: false,
      header: false,
      brand: true,
      footer: true,
    });
    expect(
      previewFrameOf({
        type: "empty",
        options: { hideBrand: true, hideFooter: true, fillHeight: true },
      }),
    ).toMatchObject({ brand: false, footer: false, fillHeight: true });
  });

  it("follows the dashboard layouts' options", () => {
    expect(
      previewFrameOf({
        type: "default",
        options: { fullWidth: false, hideHeader: true, fillHeight: true },
      }),
    ).toMatchObject({ fullWidth: false, header: false, fillHeight: true });
  });
});

describe("the layout a render carries", () => {
  it("is sent with the page that names one, and left out of one that names none (fails when the viewer drops it)", () => {
    const page = {
      id: "counter",
      title: "Counter",
      place: { kind: "app" as const },
      options: {},
      tree: [],
      paths: {},
    };
    const layout: PreviewPageLayout = {
      type: "empty",
      options: { hideFooter: true },
    };
    expect(
      mockupPageRender({ ...page, layout }, [], NAVIGATION, "light").pageLayout,
    ).toEqual(layout);
    expect(mockupPageRender(page, [], NAVIGATION, "light")).not.toHaveProperty(
      "pageLayout",
    );
  });

  it("is refused when it names no layout or an option that is not a boolean a layout takes (fails when the guard skips the options)", () => {
    const render = (pageLayout: JsonValue) =>
      parsePreviewMessage({
        channel: PREVIEW_CHANNEL,
        type: "render",
        tree: [],
        pageLayout,
      });
    expect(render({ type: "empty" })).toBeDefined();
    expect(render({ type: "kiosk" })).toBeUndefined();
    expect(render({ type: "empty", options: { hideFooter: "yes" } })).toBe(
      undefined,
    );
    expect(render({ type: "empty", options: { sticky: true } })).toBe(
      undefined,
    );
  });

  it("is read from the mockup state the server sends, and a page with a broken one refuses the state", () => {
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
    expect(
      parseMockupState(state({ type: "empty" }))?.pages[0]?.layout,
    ).toEqual({ type: "empty" });
    expect(parseMockupState(state("empty"))).toBeUndefined();
  });
});

describe("a page drawn in its layout", () => {
  it("has no page header in the empty layout, nor with hideHeader, and keeps it otherwise (fails when the header ignores the layout)", async () => {
    await mountPreview({ type: "empty" });
    expect(previewHost().querySelector("[data-dms-preview-header]")).toBeNull();
    expect(previewHost().querySelectorAll("[data-probe]")).toHaveLength(2);
    unmountPreview();

    await mountPreview({ type: "form-page", options: { hideHeader: true } });
    expect(previewHost().querySelector("[data-dms-preview-header]")).toBeNull();
    unmountPreview();

    await mountPreview({ type: "settings" });
    expect(
      previewHost().querySelector("[data-dms-preview-header]"),
    ).not.toBeNull();
  });

  it("lets its last block take the height left when the layout fills its frame (fails when fillHeight is not drawn)", async () => {
    await mountPreview({ type: "empty", options: { fillHeight: true } });
    const blocks = [
      ...previewHost().querySelectorAll("[data-dms-preview-block]"),
    ];
    expect(blocks.map((block) => block.classList.contains("flex-1"))).toEqual([
      false,
      true,
    ]);
    expect(
      previewHost()
        .querySelector(".dms-page-stack")
        ?.classList.contains("flex-1"),
    ).toBe(true);
  });

  it("grows with its blocks without fillHeight", async () => {
    await mountPreview({ type: "empty" });
    expect(previewHost().querySelector(".flex-1")).toBeNull();
  });
});

describe("the preview's layout around a page", () => {
  it("draws no sidebar and no top bar in the empty layout, though the render carries the mockup's navigation, but the logo and the theme toggle, inert (fails when the dashboard frame is drawn around a full-screen page)", async () => {
    await mountLayout(
      { type: "empty", options: { hideFooter: true } },
      NAVIGATION,
    );
    expect(
      previewHost().querySelector("[data-dms-preview-navigation]"),
    ).toBeNull();
    expect(previewHost().querySelector("aside")).toBeNull();
    expect(previewHost().querySelector("[data-page]")).not.toBeNull();

    const brand = previewHost().querySelector("[data-dms-preview-brand]");
    expect(brand?.querySelector("img[alt=logo]")).not.toBeNull();
    expect(
      brand?.querySelector('button[aria-label="empty_layout.theme_toggle"]'),
    ).not.toBeNull();
    expect(brand?.hasAttribute("inert")).toBe(true);
  });

  it("draws the empty layout's own glow, theme toggle and logo (fails when the preview's brand differs from the layout's)", async () => {
    const { default: EmptyLayout } =
      await import("../layers/dms-layout/app/custom-layouts/EmptyLayout.vue");
    vi.stubGlobal("useColorModePreference", () => ref("light"));
    vi.stubGlobal("useForcedColorMode", () => ref(undefined));
    vi.stubGlobal("useForcedColorModeReason", () => ref(undefined));
    mountInPreview(() => h(EmptyLayout));
    const layoutBrand = [...previewHost().querySelectorAll(":scope > div > *")]
      .filter((element) => element.matches(":not(main, main ~ *)"))
      .map((element) => element.outerHTML)
      .join("");
    unmountPreview();
    previewHost().replaceChildren();

    await mountLayout({ type: "empty" });
    const brand = previewHost()
      .querySelector("[data-dms-preview-brand]")
      ?.cloneNode(true);
    if (!(brand instanceof Element))
      throw new Error("the preview drew no brand");
    expect(brand.hasAttribute("inert")).toBe(true);
    brand.removeAttribute("inert");
    brand.removeAttribute("data-dms-preview-brand");
    expect(brand.outerHTML).toBe(layoutBrand);
  });

  it("draws the footer under the page, inert, so its language switcher changes nobody's language", async () => {
    await mountLayout({ type: "empty", options: { hideBrand: true } });
    const footer = previewHost().querySelector("footer");
    if (!footer) throw new Error("the empty layout drew no footer");
    expect(footer.querySelector("select")).not.toBeNull();
    expect(footer.closest("[inert]")).not.toBeNull();
    expect(previewHost().querySelector("img[alt=logo]")).toBeNull();
  });

  it("leaves out the logo and the footer the empty layout's options hide", async () => {
    await mountLayout({
      type: "empty",
      options: { hideBrand: true, hideFooter: true },
    });
    expect(previewHost().querySelector("img[alt=logo]")).toBeNull();
    expect(previewHost().querySelector("button")).toBeNull();
    expect(
      previewHost().querySelector(
        "[data-dms-preview-brand] [aria-hidden=true]",
      ),
    ).not.toBeNull();
    expect(previewHost().querySelector("footer")).toBeNull();
    expect(previewHost().querySelector("[data-page]")).not.toBeNull();
  });

  it("draws none of the empty layout's chrome around a page of the dashboard frame", async () => {
    await mountLayout({ type: "form-page" });
    expect(previewHost().querySelector("[data-dms-preview-brand]")).toBeNull();
    expect(previewHost().querySelector("footer")).toBeNull();
  });

  it("tells the page to fill its frame only when the layout says so", async () => {
    await mountLayout({
      type: "empty",
      options: { hideBrand: true, hideFooter: true, fillHeight: true },
    });
    expect(previewHost().querySelector("output")?.textContent).toBe("true");
    unmountPreview();
    await mountLayout({ type: "default" });
    expect(previewHost().querySelector("output")?.textContent).toBe("false");
  });

  it("draws the settings navigation of the real settings shell beside the page, and leaves it live for the viewer, as the dashboard's own is (fails when the preview makes its navigation inert again)", async () => {
    const settingsNav = () =>
      previewHost().querySelector('nav[aria-label="page.settings.title"]');

    await mountLayout({ type: "settings" });
    expect(settingsNav()?.hasAttribute("inert")).toBe(false);
    expect(
      settingsNav()?.nextElementSibling?.querySelector("[data-page]"),
    ).not.toBeNull();
    unmountPreview();

    const { default: SettingsShell } =
      await import("../layers/dms-layout/app/entries/components/pages/settings/shell/SettingsShell");
    mountInPreview(() => h(SettingsShell));
    expect(settingsNav()?.hasAttribute("inert")).toBe(false);
    expect(settingsNav()?.hasAttribute("data-dms-preview-navigation")).toBe(
      false,
    );
  });

  it("keeps the page mounted when its layout changes, so its blocks are not drawn again from scratch (fails when each layout draws its own slot)", async () => {
    await mountLayout();
    const page = previewHost().querySelector("[data-page]");
    previewPageLayout.value = {
      type: "empty",
      options: { hideBrand: true, hideFooter: true },
    };
    await nextTick();
    expect(previewHost().querySelector("[data-page]")).toBe(page);
    previewPageLayout.value = { type: "form-page" };
    await nextTick();
    expect(previewHost().querySelector("[data-page]")).toBe(page);
    previewPageLayout.value = { type: "settings" };
    await nextTick();
    expect(previewHost().querySelector("[data-page]")).toBe(page);
    previewPageLayout.value = { type: "default" };
    await nextTick();
    expect(previewHost().querySelector("[data-page]")).toBe(page);
  });
});

describe("the padding around a page", () => {
  const SPACING = /^(?:\w+:)?p[xytrbl]?-/;
  const spacingOf = (element: Element | null) =>
    [...(element?.classList ?? [])].filter((name) => SPACING.test(name));
  const column = () => previewHost().querySelector("[data-dms-preview-column]");

  it("leaves the blocks unpadded in every layout, so the layout pads them once (fails when the preview pads inside the layout's padding)", async () => {
    const layouts: (PreviewPageLayout | undefined)[] = [
      undefined,
      { type: "settings" },
      { type: "empty" },
      { type: "empty", options: { hideBrand: true } },
    ];
    for (const pageLayout of layouts) {
      await mountPreview(pageLayout);
      expect(
        spacingOf(previewHost().querySelector("[data-dms-block-preview]")),
      ).toEqual([]);
      unmountPreview();
    }
  });

  it("gives a page of the default layout and of settings the dashboard panel's top padding (fails when only settings get it, or it drifts from the panel's)", async () => {
    const panelBody = appConfig.ui.dashboardPanel.slots.body.split(" ");
    for (const type of ["default", "settings"] as const) {
      await mountLayout({ type });
      const top = spacingOf(column()).filter((name) => /(?:^|:)pt-/.test(name));
      expect(top).toEqual(["pt-5", "lg:pt-7"]);
      expect(panelBody).toEqual(expect.arrayContaining(top));
      unmountPreview();
    }
  });

  it("gives a page of the empty layout EmptyLayout's own padding, under the logo and without it (fails when the preview's padding differs from the layout's)", async () => {
    const { default: EmptyLayout } =
      await import("../layers/dms-layout/app/custom-layouts/EmptyLayout.vue");
    vi.stubGlobal("useColorModePreference", () => ref("light"));
    vi.stubGlobal("useForcedColorMode", () => ref(undefined));
    vi.stubGlobal("useForcedColorModeReason", () => ref(undefined));
    for (const hideBrand of [false, true]) {
      mountInPreview(() => h(EmptyLayout, { hideBrand }));
      const real = spacingOf(previewHost().querySelector("main"));
      unmountPreview();
      previewHost().replaceChildren();

      await mountLayout({ type: "empty", options: { hideBrand } });
      expect(spacingOf(column())).toEqual(expect.arrayContaining(real));
      expect(
        spacingOf(column()).filter((name) => !real.includes(name)),
      ).toEqual(["lg:px-5"]);
      unmountPreview();
    }
  });

  it("reserves no scrollbar gutter around an embed drawn without the dashboard's top bar, such as a docs page's (fails when a docs embed keeps the panel's gutter)", async () => {
    await mountLayout();
    const stage = previewHost().querySelector("[data-dms-preview-stage]");
    expect([...(stage?.classList ?? [])]).not.toContain(
      "[scrollbar-gutter:stable]",
    );
  });

  it("leaves SettingsLayout's space under a settings page's header, and DashboardPageBody's under another (fails when settings get the default's)", async () => {
    const spaceUnder = () =>
      spacingOf(previewHost().querySelector("[data-dms-preview-header]"));
    await mountPreview({ type: "settings" });
    expect(spaceUnder()).toEqual(["pb-5"]);
    unmountPreview();
    await mountPreview({ type: "default" });
    expect(spaceUnder()).toEqual(["pb-6"]);
  });

  it("takes the container's gutters off and pads nothing when the page says no padding (fails when padding: false leaves the frame's padding)", async () => {
    previewPadding.value = false;
    await mountLayout({ type: "default" });
    expect(spacingOf(column())).toEqual(["px-0", "sm:px-0", "lg:px-0"]);
  });
});
