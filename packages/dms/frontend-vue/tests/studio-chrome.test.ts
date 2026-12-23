// @vitest-environment jsdom
import { createHead, renderDOMHead } from "@unhead/vue/client";
import {
  createApp,
  h,
  nextTick,
  type App,
  type FunctionalComponent,
} from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import MockupLayout from "../layers/dms-layout/app/custom-layouts/MockupLayout.vue";
import { useStudioReturn } from "../layers/dms-ui/app/entries/composables/layout/studioReturn";
import { stubMockupRuntime, UButton } from "./helpers/mockup-runtime";

const DashboardGroup: FunctionalComponent = (_, { attrs, slots }) =>
  h("div", { ...attrs, "data-group": "" }, slots.default?.());

let app: App | undefined;
let head: ReturnType<typeof createHead> | undefined;

type Props = { place?: "list" | "new"; description?: string };

async function mountLayout(
  props: Props = {},
  translate?: (text: string) => string,
): Promise<HTMLElement> {
  stubMockupRuntime();
  if (translate) {
    vi.stubGlobal("useTranslation", () => ({ processI18n: translate }));
  }
  const host = document.createElement("div");
  document.body.append(host);
  head = createHead();
  app = createApp({
    render: () => h(MockupLayout, props, () => h("article", "the page")),
  });
  app.use(head);
  app.component("UDashboardGroup", DashboardGroup);
  app.component("UButton", UButton);
  app.mount(host);
  await nextTick();
  await renderDOMHead(head);
  return host;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
  head = undefined;
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-dms-studio");
  vi.unstubAllGlobals();
});

describe("the Studio layout", () => {
  it.each<[string, Props]>([
    ["the viewer", {}],
    ["the list", { place: "list" }],
    ["the New mockup page", { place: "new" }],
  ])(
    "marks <html> as the Studio on %s, which the fixed theme is scoped to (fails on a mark only the pages with a header set)",
    async (_, props) => {
      await mountLayout(props);
      expect(document.documentElement.hasAttribute("data-dms-studio")).toBe(
        true,
      );
    },
  );

  it.each<[string, Props]>([
    ["the viewer", {}],
    ["the list", { place: "list" }],
    ["the New mockup page", { place: "new" }],
  ])(
    "holds %s inside the DMS chrome, which the platform's atom settings skip (fails on a list or New mockup page that a platform button setting restyles)",
    async (_, props) => {
      const host = await mountLayout(props);
      expect(
        host.querySelector("article")?.closest("[data-dms-chrome]"),
      ).not.toBeNull();
    },
  );

  it("draws no header for the viewer, which draws its own (fails on a layout that always draws one)", async () => {
    const host = await mountLayout();
    expect(host.querySelector("[data-dms-studio-header]")).toBeNull();
    expect(host.querySelector("[data-dms-studio-wordmark]")).toBeNull();
    expect(host.querySelector("article")).not.toBeNull();
  });

  it("draws, on the list, the wordmark and the current crumb Mockups, which is no link (fails on a crumb that links to the page it is on, or one without aria-current)", async () => {
    const host = await mountLayout({ place: "list" });
    const header = host.querySelector("[data-dms-studio-header]");
    expect(
      header?.querySelector("[data-dms-studio-wordmark]")?.textContent?.trim(),
    ).toBe("dms.mockup.studio.name");
    const crumb = header?.querySelector("[data-dms-studio-crumb-mockups]");
    expect(crumb?.textContent?.trim()).toBe("dms.mockup.studio.mockups");
    expect(crumb?.getAttribute("aria-current")).toBe("page");
    expect(crumb?.hasAttribute("to")).toBe(false);
    expect(host.querySelector("article")).not.toBeNull();
  });

  it("draws, on the New mockup page, a link to the list, then New mockup, the current place (fails on a path without the way back, or one that goes to the app)", async () => {
    const host = await mountLayout({ place: "new" });
    const header = host.querySelector("[data-dms-studio-header]");
    const back = header?.querySelector("[data-dms-studio-crumb-mockups]");
    expect(back?.getAttribute("to")).toBe("/studio");
    expect(back?.textContent?.trim()).toBe("dms.mockup.studio.mockups");
    expect(back?.hasAttribute("aria-current")).toBe(false);
    expect(
      header
        ?.querySelector('[data-dms-studio-path] [aria-current="page"]')
        ?.textContent?.trim(),
    ).toBe("dms.mockup.studio.new_mockup");
  });

  it("shows the page's description as a muted line under the header, only when it has one (fails on an empty line for a page without one)", async () => {
    const described = await mountLayout({
      place: "list",
      description: "Every mockup of the project",
    });
    expect(
      described.querySelector("[data-dms-studio-description]")?.textContent,
    ).toBe("Every mockup of the project");
    app?.unmount();
    document.body.innerHTML = "";
    const bare = await mountLayout({ place: "list" });
    expect(bare.querySelector("[data-dms-studio-description]")).toBeNull();
  });

  it("translates a description given as an i18n key, as the page header did (fails on a raw `$dms.mockup...` key under the header)", async () => {
    const host = await mountLayout(
      { place: "list", description: "$dms.mockup.mockups_description" },
      (text) => (text.startsWith("$") ? `translated ${text.slice(1)}` : text),
    );
    expect(
      host.querySelector("[data-dms-studio-description]")?.textContent?.trim(),
    ).toBe("translated dms.mockup.mockups_description");
  });

  it("draws no DMS sidebar or header (fails on a layout that wraps the page in the dashboard frame)", async () => {
    const host = await mountLayout({ place: "list" });
    expect(host.querySelector("nav:not([data-dms-studio-path])")).toBeNull();
    expect(host.querySelectorAll("header")).toHaveLength(1);
  });
});

describe("App, the way out of the Studio", () => {
  function appLink(host: HTMLElement): string | null | undefined {
    return host
      .querySelector("[data-dms-studio-app]")
      ?.getAttribute("to");
  }

  it.each(["list", "new"] as const)(
    "is the first control of the header on the %s page (fails when it stays at the right end)",
    async (page) => {
      const host = await mountLayout({ place: page });
      expect(
        host
          .querySelector(
            "[data-dms-studio-header] button, [data-dms-studio-header] a",
          )
          ?.hasAttribute("data-dms-studio-app"),
      ).toBe(true);
    },
  );

  it("leads to the page the user entered the Studio from (fails on a link that always leads home)", async () => {
    const host = await mountLayout({ place: "list" });
    useStudioReturn().value = "/orders?tab=open";
    await nextTick();
    expect(appLink(host)).toBe("/orders?tab=open");
  });

  it("leads home while nothing was recorded, as after a direct visit (fails on a link without a target)", async () => {
    const host = await mountLayout({ place: "list" });
    expect(appLink(host)).toBe("/");
  });
});
