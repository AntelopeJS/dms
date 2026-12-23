// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import {
  flush,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountTopBarViewer, topBarTab } from "./helpers/mockup-topbar";

let viewer: MountedViewer;
let runtime: MockupRuntime;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const tab = (value: string) => topBarTab(viewer.host, value);
const mockups = () => defined(find("[data-dms-studio-crumb-mockups]"));
const diagram = () => find('[data-dms-mockup-crumb="diagram"]');
const design = () => find('[data-dms-mockup-crumb="design"]');
/** The place that ends the path under the mockup, and nothing when the mockup itself ends it. */
const place = () => find("[data-dms-mockup-place]")?.textContent?.trim();
const tipOf = (element: Element | null) =>
  element?.closest("[data-tooltip]")?.getAttribute("data-tooltip");
const keysOf = (element: Element | null) =>
  element?.closest("[data-tooltip]")?.getAttribute("data-tooltip-kbds");

async function mountBuilder(query?: Record<string, string>): Promise<void> {
  ({ viewer, runtime } = await mountTopBarViewer({}, query));
}

/** Moves the viewer to another of its URLs, as the browser's back button does. */
async function visit(query: Record<string, string>): Promise<void> {
  runtime.route.query = { ...query };
  await flush();
}

async function click(element: HTMLElement | null): Promise<void> {
  defined(element).click();
  await flush();
}

/** Expects the path to end with the mockup: its title is the current place, on its menu and no link. */
function expectMockupLast(): void {
  expect(diagram()).toBeNull();
  expect(place()).toBeUndefined();
  expect(
    find("[data-dms-mockup-title]")?.getAttribute("aria-current"),
  ).toBe("page");
  expect(find("[data-dms-mockup-title-menu]")?.textContent?.trim()).toBe(
    "demo",
  );
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the path of the top bar", () => {
  it("draws App as its only arrow, on an open page as on the diagram (fails when a parent of the path keeps the back arrow)", async () => {
    await mountBuilder();
    const arrows = () =>
      [
        ...viewer.host.querySelectorAll(
          '[data-dms-mockup-topbar] [icon="i-ph-arrow-left"]',
        ),
      ].map((button) => button.textContent?.trim());

    expect(arrows()).toEqual(["dms.mockup.studio.app"]);
    await click(diagram());
    expect(arrows()).toEqual(["dms.mockup.studio.app"]);
  });

  it("reads Mockups, the mockup, the page while one is open; the mockup closes the page, with Escape in its tooltip (fails when the page is missing or a link, or the mockup leaves the editor)", async () => {
    await mountBuilder();

    expect(mockups().getAttribute("to")).toBe("/studio");
    expect(diagram()?.textContent).toBe("demo");
    expect(diagram()?.getAttribute("to")).toBe("/studio/demo");
    expect(tipOf(diagram())).toBe("dms.mockup.close_page");
    expect(keysOf(diagram())).toBe('["Esc"]');
    expect(place()).toBe("Orders");
    expect(find("[data-dms-mockup-place]")?.getAttribute("aria-current")).toBe(
      "page",
    );
    expect(find("[data-dms-mockup-place]")?.hasAttribute("to")).toBe(false);

    await click(diagram());

    expect(runtime.pushes).toEqual([{}]);
    expectMockupLast();
  });

  it("leaves a click for a new tab to the link (fails when Ctrl and a click close the page on screen)", async () => {
    await mountBuilder();

    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
    });
    diagram()?.dispatchEvent(event);
    await flush();

    expect(event.defaultPrevented).toBe(false);
    expect(runtime.pushes).toEqual([]);
    expect(diagram()).not.toBeNull();
  });

  it("ends with the mockup on the diagram, under Mockups, a link (fails when the current place is a link)", async () => {
    await mountBuilder({ name: "demo" });

    expect(mockups().getAttribute("to")).toBe("/studio");
    expect(mockups().hasAttribute("aria-current")).toBe(false);
    expectMockupLast();
  });

  it.each(["view_database", "mode_design"])(
    "ends with the mockup on the %s tab, though a page is open behind it (fails when the path names the hidden page)",
    async (view) => {
      await mountBuilder();

      await click(tab(view));

      expectMockupLast();
      expect(runtime.pushes).toEqual([]);
    },
  );

  it("names the module store while it is open, and leaves it for the diagram (fails when the path names a page under it)", async () => {
    await mountBuilder({ name: "demo", store: "1" });
    expect(place()).toBe("dms.mockup.store_title");

    await click(diagram());

    expect(runtime.route.query.store).toBeUndefined();
    expectMockupLast();
  });

  it("names the build page, and leaves it for the diagram, not for the page the URL also names (fails when the mockup's title opens that page)", async () => {
    await mountBuilder();
    await visit({ mode: "build", page: "orders" });
    expect(place()).toBe("dms.mockup.build_page.place");
    expect(tipOf(diagram())).toBe("dms.mockup.shortcut_close_build");
    expect(keysOf(diagram())).toBe('["Esc"]');

    await click(diagram());

    expect(runtime.route.query.mode).toBeUndefined();
    expect(runtime.route.query.page).toBeUndefined();
    expectMockupLast();
  });

  it.each([
    ["a page", { page: "orders" }],
    ["the build page", { mode: "build" }],
  ])(
    "keeps Rename on %s, on a menu named beside the link (fails when the title turned link loses its menu, or its button has no name)",
    async (_name, query) => {
      await mountBuilder();
      await visit(query);
      const menu = defined(find("[data-dms-mockup-title-menu]"));
      expect(menu.getAttribute("aria-label")).toBe("dms.mockup.title_menu");
      expect(menu.textContent?.trim()).toBe("");

      await click(find("[data-dms-mockup-title-edit]"));

      expect(find("[data-dms-mockup-title-input]")).not.toBeNull();
      expect(diagram()).toBeNull();
    },
  );
});

describe("the path of the top bar in the deep view of the Design system", () => {
  const DEEP = { name: "demo", focus: "block:TableView" };

  it("reads Design system above the node, and leaves the deep view for its canvas (fails when it leaves the tab, or closes a page)", async () => {
    await mountBuilder(DEEP);
    await click(tab("mode_design"));

    expect(design()?.textContent).toBe("dms.mockup.mode_design");
    expect(design()?.getAttribute("to")).toBe("/studio/demo?mode=design");
    expect(place()).toBe("TableView");

    await click(design());

    expect(runtime.route.query.focus).toBeUndefined();
    expect(runtime.route.query.mode).toBe("design");
    expect(runtime.pushes).toEqual([]);
    expect(design()).toBeNull();
    expectMockupLast();
  });

  it("goes from the deep view to the diagram with the mockup's title, closing the page open behind (fails when the title shows that page)", async () => {
    await mountBuilder();
    await visit({ mode: "design", page: "orders", focus: DEEP.focus });

    await click(diagram());

    expect(runtime.route.query.mode).toBeUndefined();
    expect(runtime.route.query.page).toBeUndefined();
    expectMockupLast();
  });

  it("names no node on the other tabs, though a deep view is open behind (fails when the path leaves a deep view the tab does not show)", async () => {
    await mountBuilder(DEEP);

    expectMockupLast();
    await click(tab("view_database"));

    expectMockupLast();
    expect(runtime.route.query.focus).toBe("block:TableView");
  });
});

describe("the top bar: picking the Diagram tab again", () => {
  it("closes the open page, back to the diagram (fails when the tab does nothing for the item already selected)", async () => {
    await mountBuilder();
    expect(diagram()).not.toBeNull();

    await click(tab("view_pages"));

    expect(diagram()).toBeNull();
    expect(runtime.pushes).toEqual([{}]);
  });

  it("closes nothing on the Overview, and not from another tab (fails when the reselect closes a page from the Design system tab)", async () => {
    await mountBuilder();
    await click(tab("mode_design"));
    await click(tab("mode_design"));

    expect(runtime.pushes).toEqual([]);

    await click(tab("view_pages"));

    expect(runtime.pushes).toEqual([]);
    expect(diagram()).not.toBeNull();
  });
});
