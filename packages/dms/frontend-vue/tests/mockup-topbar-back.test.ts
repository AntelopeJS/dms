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

async function mountBuilder(query?: Record<string, string>): Promise<void> {
  ({ viewer, runtime } = await mountTopBarViewer({}, query));
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the top bar: the way back", () => {
  const back = () => defined(find("[data-dms-mockup-back]"));

  it("reads Diagram and closes the page without leaving the editor while a page is open, with the Escape tooltip (fails when it still links to the mockups, or its label stays Mockups)", async () => {
    await mountBuilder();

    expect(back().getAttribute("data-dms-mockup-back")).toBe("diagram");
    expect(back().textContent?.trim()).toBe("dms.mockup.back_diagram");
    expect(back().hasAttribute("to")).toBe(false);
    expect(back().closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
      "dms.mockup.close_page",
    );
    expect(
      back().closest("[data-tooltip]")?.getAttribute("data-tooltip-kbds"),
    ).toBe('["Esc"]');
    expect(find('[data-dms-mockup-back="diagram"]')).not.toBeNull();

    back().click();
    await flush();

    expect(find('[data-dms-mockup-back="diagram"]')).toBeNull();
    expect(runtime.pushes).toEqual([{}]);
    expect(back().getAttribute("data-dms-mockup-back")).toBe("mockups");
  });

  it("links to the mockups on the Overview (fails when the Overview closes a page that is not open)", async () => {
    await mountBuilder({ name: "demo" });

    expect(back().getAttribute("data-dms-mockup-back")).toBe("mockups");
    expect(back().getAttribute("to")).toBe("/studio");
    expect(back().textContent?.trim()).toBe("dms.mockup.back");
  });

  it.each(["view_database", "mode_design"])(
    "links to the mockups from the %s tab, though a page is open behind it (fails when another tab's back button closes the hidden page)",
    async (view) => {
      await mountBuilder();

      tab(view).click();
      await flush();

      expect(back().getAttribute("data-dms-mockup-back")).toBe("mockups");
      expect(back().getAttribute("to")).toBe("/studio");
      expect(runtime.pushes).toEqual([]);
    },
  );
});

describe("the top bar: the way back from the deep view of the Design system", () => {
  const back = () => defined(find("[data-dms-mockup-back]"));
  const DEEP = { name: "demo", focus: "block:TableView" };

  it("reads Design system in the Design system tab while its deep view is open, and leaves the deep view without leaving the editor (fails when it keeps linking to the mockups, or closes a page)", async () => {
    await mountBuilder(DEEP);
    tab("mode_design").click();
    await flush();

    expect(back().getAttribute("data-dms-mockup-back")).toBe("design");
    expect(back().textContent?.trim()).toBe("dms.mockup.back_design");
    expect(back().hasAttribute("to")).toBe(false);

    back().click();
    await flush();

    expect(runtime.route.query.focus).toBeUndefined();
    expect(runtime.pushes).toEqual([]);
    expect(back().getAttribute("data-dms-mockup-back")).toBe("mockups");
    expect(back().getAttribute("to")).toBe("/studio");
  });

  it("keeps linking to the mockups on the other tabs, though a deep view is open behind (fails when the back button leaves a deep view the tab does not show)", async () => {
    await mountBuilder(DEEP);

    expect(back().getAttribute("data-dms-mockup-back")).toBe("mockups");
    tab("view_database").click();
    await flush();

    expect(back().getAttribute("data-dms-mockup-back")).toBe("mockups");
    expect(runtime.route.query.focus).toBe("block:TableView");
  });
});

describe("the top bar: picking the Diagram tab again", () => {
  it("closes the open page, back to the diagram (fails when the tab does nothing for the item already selected)", async () => {
    await mountBuilder();
    expect(find('[data-dms-mockup-back="diagram"]')).not.toBeNull();

    tab("view_pages").click();
    await flush();

    expect(find('[data-dms-mockup-back="diagram"]')).toBeNull();
    expect(runtime.pushes).toEqual([{}]);
  });

  it("closes nothing on the Overview, and not from another tab (fails when the reselect closes a page from the Design system tab)", async () => {
    await mountBuilder();
    tab("mode_design").click();
    await flush();
    tab("mode_design").click();
    await flush();

    expect(runtime.pushes).toEqual([]);

    tab("view_pages").click();
    await flush();

    expect(runtime.pushes).toEqual([]);
    expect(find('[data-dms-mockup-back="diagram"]')).not.toBeNull();
  });
});
