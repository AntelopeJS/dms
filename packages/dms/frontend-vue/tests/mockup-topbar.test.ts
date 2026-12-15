// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { defined } from "./helpers/defined";
import { HEALTH_ITEM, MENU_ITEM, menuItem } from "./helpers/mockup-menu";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { ENTITIES } from "./helpers/mockup-database";
import { mountOverviewViewer } from "./helpers/mockup-overview";
import type {
  MockupIssue,
  MockupState,
  MockupWarning,
} from "../layers/dms-ui/app/entries/utils/mockup";

/** A window whose media queries all hold, as a wide one answers the search's breakpoint. */
const WIDE = (query: string) => ({
  matches: true,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
});
/** A window whose media queries none holds. */
const NARROW = (query: string) => ({ ...WIDE(query), matches: false });

let viewer: MountedViewer;
let runtime: MockupRuntime;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const items = () =>
  [
    ...viewer.host.querySelectorAll(
      "[data-menu-item]:not([data-dms-mockup-title-edit])",
    ),
  ]
    .map((item) => item.getAttribute("data-menu-item"))
    .filter((label) => label !== "dms.mockup.agent_copy_prompt");
const checked = (label: Parameters<typeof menuItem>[1]) =>
  menuItem(viewer.host, label)?.getAttribute("aria-checked");

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const WARNING: MockupWarning = {
  path: "/pages/0/tree/0/options/to",
  message: 'KpiCard does not know the key "to"',
  title: 'KpiCard does not know the key "to"',
  hint: "Remove the key",
};

const ISSUE: MockupIssue = {
  path: "",
  message: "Unreadable JSON",
  title: "The spec is not valid JSON",
  hint: "Fix the syntax of the file",
};

/** The controls of the bar itself: its buttons, links and tabs, not the items of its menus, which the dropdown stub draws beside their triggers. */
const controlsOf = (bar: Element) =>
  [
    ...bar.querySelectorAll(
      "button:not([role^='menuitem']):not([role='radio']), a",
    ),
  ].flatMap((control) =>
    control
      .getAttributeNames()
      .filter((name) => name.startsWith("data-dms-mockup-"))
      .slice(0, 1),
  );

async function mountBuilder(
  state: Partial<MockupState> = {},
  query?: Record<string, string>,
): Promise<void> {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("useComponentEvent", () => ({ sendComponentEvent: vi.fn() }));
  vi.stubGlobal("useWatch", () => ({ state: ref({}) }));
  runtime = stubMockupRuntime(query ? { query } : {});
  viewer = await mountViewer();
  await viewer.publish("state", mockupState({ entities: ENTITIES, ...state }));
  await viewer.say({ type: "ready" });
}
const tab = (value: string) =>
  defined(
    find(`[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${value}"]`),
  );

describe("the Studio header of the top bar", () => {
  it("draws the Studio's header: the wordmark first, drawn in capitals by CSS, and Back to app last (fails on a bar without the Studio's chrome, on a typed `STUDIO` a screen reader would spell, or on Back to app before the actions)", async () => {
    await mountBuilder();
    const bar = defined(find("[data-dms-mockup-topbar]"));
    const [left, , right] = [...bar.children];
    const wordmark = left?.firstElementChild;
    expect(wordmark?.hasAttribute("data-dms-studio-wordmark")).toBe(true);
    expect(wordmark?.textContent?.trim()).toBe("dms.mockup.studio.name");
    expect(wordmark?.classList.contains("uppercase")).toBe(true);
    expect(wordmark?.classList.contains("text-primary")).toBe(true);
    expect(
      right?.lastElementChild?.hasAttribute("data-dms-studio-back-to-app"),
    ).toBe(true);
  });

  it("titles the tab with the mockup's title, else its name, then the Studio (fails on a tab still named for the app, or one that drops the mockup)", async () => {
    await mountBuilder({ title: "Order desk" });
    await vi.waitFor(() =>
      expect(document.title).toBe("Order desk · dms.mockup.studio.name"),
    );
  });
});

describe("the top bar", () => {
  it("holds the way back, the title, the view tabs, Search, Preview, Build it with its arrow and the menu, and no health badge, no Export PDF and no agent button (fails when a control stays in the bar that the menu now holds)", async () => {
    await mountBuilder();
    const bar = defined(find("[data-dms-mockup-topbar]"));
    const [left, middle, right] = [...bar.children];

    expect(left?.querySelector("[data-dms-mockup-back]")).not.toBeNull();
    expect(left?.querySelector("[data-dms-mockup-title-menu]")).not.toBeNull();
    expect(middle?.querySelector("[data-dms-mockup-view]")).not.toBeNull();
    expect(
      [...(middle?.querySelectorAll('[role="radio"]') ?? [])].map((segment) =>
        segment.getAttribute("aria-label"),
      ),
    ).toEqual([
      "dms.mockup.view_pages",
      "dms.mockup.view_database",
      "dms.mockup.mode_design",
    ]);
    expect(controlsOf(left ?? bar)).toContain("data-dms-mockup-search");
    expect(controlsOf(right ?? bar)).toEqual([
      "data-dms-mockup-preview-toggle",
      "data-dms-mockup-build",
      "data-dms-mockup-build-menu",
      "data-dms-mockup-more",
    ]);
    for (const control of [
      "health",
      "export-pdf",
      "own-agent-toggle",
      "undo",
      "redo",
      "comment",
    ]) {
      expect(
        bar.querySelector(
          `[data-dms-mockup-${control}]:not([role^="menuitem"])`,
        ),
        control,
      ).toBeNull();
    }
    expect(bar.querySelector("[data-dms-mockup-issue-count]")).toBeNull();
  });

  it("draws Search as a field right after the title, ahead of the view tabs, labelled and hinted with the shortcut the table holds (fails when it stays a bare magnifier on the right, or hard-codes the hint)", async () => {
    vi.stubGlobal("matchMedia", WIDE);
    await mountBuilder();
    const left = defined(find("[data-dms-mockup-topbar]")?.children[0]);
    const search = defined(find("[data-dms-mockup-search]"));

    expect(search.parentElement).toBe(left);
    expect(
      search.previousElementSibling?.querySelector(
        "[data-dms-mockup-title-menu]",
      ),
    ).not.toBeNull();
    expect(search.dataset.searchCollapsed).toBe("false");
    expect(search.textContent).toBe("dms.mockup.search.field");
    expect(JSON.parse(search.dataset.searchKbds ?? "[]")).toEqual(["Ctrl K"]);
  });

  it("collapses Search to its bare magnifier, named for assistive tech, below the breakpoint (fails when a narrow window keeps the 200 px field)", async () => {
    vi.stubGlobal("matchMedia", NARROW);
    await mountBuilder();
    const search = defined(find("[data-dms-mockup-search]"));

    expect(search.dataset.searchCollapsed).toBe("true");
    expect(search.textContent).toBe("");
    expect(search.getAttribute("aria-label")).toBe("dms.mockup.search.field");
  });

  it("opens the mockup search from a click on Search, once (fails when the button is not wired to the search, or its own handler opens it before the toggle closes it again)", async () => {
    await mountBuilder();

    defined(find("[data-dms-mockup-search]")).click();
    await flush();

    expect(find("[data-dms-mockup-search-dialog]")).not.toBeNull();
  });

  it("shows no Preview on a bar without a page open, which holds the same controls otherwise (fails when Preview shows on the Overview)", async () => {
    await mountBuilder({}, { name: "demo" });
    const bar = defined(find("[data-dms-mockup-topbar]"));

    expect(bar.querySelector("[data-dms-mockup-preview-toggle]")).toBeNull();
    expect(controlsOf(bar.children[2] ?? bar)).toEqual([
      "data-dms-mockup-build",
      "data-dms-mockup-build-menu",
      "data-dms-mockup-more",
    ]);
  });

  it("lists Health, History, Export PDF, my agent and the shortcuts, then the two widths, in the menu on a page (fails when an item is missing or out of its group)", async () => {
    await mountBuilder();

    expect(items()).toEqual([
      HEALTH_ITEM,
      MENU_ITEM.history,
      MENU_ITEM.exportPdf,
      MENU_ITEM.ownAgent,
      MENU_ITEM.shortcuts,
      MENU_ITEM.desktop,
      MENU_ITEM.mobile,
    ]);
  });

  it("marks the width of the frame on its menu item, and moves the frame to the other width on a pick (fails when the width is not marked, or a pick leaves the frame as it was)", async () => {
    await mountBuilder();
    expect(checked(MENU_ITEM.desktop)).toBe("true");
    expect(checked(MENU_ITEM.mobile)).toBe("false");
    expect(viewer.iframe.style.width).toBe("1280px");

    defined(menuItem(viewer.host, MENU_ITEM.mobile)).click();
    await flush();

    expect(viewer.iframe.style.width).toBe("390px");
    expect(checked(MENU_ITEM.mobile)).toBe("true");
    expect(checked(MENU_ITEM.desktop)).toBe("false");

    defined(menuItem(viewer.host, MENU_ITEM.desktop)).click();
    await flush();

    expect(viewer.iframe.style.width).toBe("1280px");
  });

  it("opens the shortcuts sheet from the menu (fails when the item is dropped with the old button)", async () => {
    await mountBuilder();
    expect(find('[role="dialog"]')).toBeNull();

    defined(menuItem(viewer.host, MENU_ITEM.shortcuts)).click();
    await flush();

    expect(find('[role="dialog"]')).not.toBeNull();
  });
});

describe("the top bar: the Health entry", () => {
  it("toggles Health from the menu and marks the more button soft while it is open (fails when the item only opens, or the button does not follow Health)", async () => {
    await mountBuilder();
    const more = () => defined(find("[data-dms-mockup-more]"));
    expect(more().getAttribute("variant")).toBe("ghost");

    defined(find("[data-dms-mockup-health]")).click();
    await flush();
    expect(find("[data-dms-mockup-health-panel]")).not.toBeNull();
    expect(more().getAttribute("variant")).toBe("soft");

    defined(find("[data-dms-mockup-health]")).click();
    await flush();
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
    expect(more().getAttribute("variant")).toBe("ghost");
  });

  it("gives the Health item the icon of the worst finding: the check at zero, the warning for warnings, the cross for an error (fails when the icon ignores the severity)", async () => {
    await mountBuilder();
    const icon = () =>
      find("[data-dms-mockup-health]")?.getAttribute("data-menu-icon");
    expect(icon()).toBe("i-ph-check-circle");

    await viewer.publish(
      "state",
      mockupState({ revision: 2, warnings: [WARNING] }),
    );
    expect(icon()).toBe("i-ph-warning");

    await viewer.publish(
      "state",
      mockupState({ revision: 3, warnings: [WARNING], issues: [ISSUE] }),
    );
    expect(icon()).toBe("i-ph-x-circle");

    await viewer.publish("state", mockupState({ revision: 4 }));
    expect(icon()).toBe("i-ph-check-circle");
  });
});

describe("the top bar: the count on the more button", () => {
  const chip = () =>
    find("[data-dms-mockup-more]")?.closest("[data-tooltip]")
      ?.firstElementChild;
  const more = () => find("[data-dms-mockup-more]");

  it("shows no count at zero, whatever the chip's colour (fails when a clean mockup keeps a number or a green badge)", async () => {
    await mountBuilder();

    expect(more()?.hasAttribute("data-dms-mockup-health-count")).toBe(false);
    expect(more()?.hasAttribute("data-dms-mockup-health-tone")).toBe(false);
    expect(chip()?.hasAttribute("data-chip")).toBe(false);
    expect(chip()?.hasAttribute("data-chip-text")).toBe(false);
    expect(find("[data-dms-mockup-more]")?.getAttribute("aria-label")).toBe(
      "dms.mockup.more",
    );
  });

  it("shows the count in the warning tone for warnings alone (fails when a warning paints the chip red or hides it)", async () => {
    await mountBuilder({
      warnings: [WARNING, { ...WARNING, path: "/pages/1" }],
    });

    expect(more()?.getAttribute("data-dms-mockup-health-count")).toBe("2");
    expect(chip()?.getAttribute("data-chip-text")).toBe("2");
    expect(more()?.getAttribute("data-dms-mockup-health-tone")).toBe("warning");
    expect(chip()?.getAttribute("data-chip")).toBe("warning");
    expect(find("[data-dms-mockup-more]")?.getAttribute("aria-label")).toBe(
      "dms.mockup.more_health 2",
    );
  });

  it("shows the count in the error tone as soon as one finding is an error (fails when the errors are counted without turning the chip red)", async () => {
    await mountBuilder({ warnings: [WARNING], issues: [ISSUE] });

    expect(more()?.getAttribute("data-dms-mockup-health-count")).toBe("2");
    expect(more()?.getAttribute("data-dms-mockup-health-tone")).toBe("error");
    expect(chip()?.getAttribute("data-chip")).toBe("error");
  });

  const bubble = () => find("[data-dms-mockup-health-bubble]");

  it("draws no bubble in the Health row of a clean mockup, and keeps the count out of the row's label (fails when a bare number or a green bubble sits by the label)", async () => {
    await mountBuilder();

    expect(bubble()).toBeNull();
    expect(find("[data-dms-mockup-health]")?.textContent?.trim()).toBe(
      "dms.mockup.health.menu",
    );
  });

  it("draws the Health row's bubble orange for warnings alone and red once one finding is an error (fails when the row shows a bare number or the tone ignores the severity)", async () => {
    await mountBuilder({
      warnings: [WARNING, { ...WARNING, path: "/pages/1" }],
    });
    expect(bubble()?.textContent?.trim()).toBe("2");
    expect(bubble()?.getAttribute("data-dms-mockup-health-bubble-tone")).toBe(
      "warning",
    );
    expect(bubble()?.getAttribute("color")).toBe("warning");
    expect(bubble()?.className).toContain("rounded-full");

    await viewer.publish(
      "state",
      mockupState({ revision: 5, warnings: [WARNING], issues: [ISSUE] }),
    );
    expect(bubble()?.textContent?.trim()).toBe("2");
    expect(bubble()?.getAttribute("color")).toBe("error");
  });
});

describe("the top bar: the PDF export", () => {
  it("swaps the dots of the more button for a spinner while the PDF prints, keeps it clickable, disables the menu item, and announces the PDF once it is saved (fails when the button is disabled by a loading state, shows no busy state, or saves without a toast)", async () => {
    await mountBuilder();
    let started: () => void = () => undefined;
    runtime.intercept((url, init) => {
      if (init?.method === "POST" && url.endsWith("/export")) {
        return new Promise((resolve) => {
          started = () => resolve({ ok: true, id: "job-1" });
        });
      }
      if (url.endsWith("/export/job-1")) {
        return Promise.resolve({ status: "done" });
      }
      return undefined;
    });
    Object.assign(runtime.authFetch, {
      raw: vi.fn(() =>
        Promise.resolve({ _data: new Blob(["%PDF"]), headers: new Headers() }),
      ),
    });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:pdf");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      () => undefined,
    );
    const more = () => defined(find("[data-dms-mockup-more]"));
    expect(more().getAttribute("icon")).toBe("i-ph-dots-three-bold");
    expect(more().hasAttribute("aria-busy")).toBe(false);

    defined(find("[data-dms-mockup-export-pdf]")).click();
    await flush();

    expect(more().getAttribute("icon")).toBe("i-ph-circle-notch");
    expect(more().getAttribute("aria-busy")).toBe("true");
    expect(more().hasAttribute("disabled")).toBe(false);
    expect(find("[data-dms-mockup-export-pdf]")?.hasAttribute("disabled")).toBe(
      true,
    );
    expect(runtime.toasts).toEqual([]);

    started();
    for (let round = 0; round < 6; round += 1) await flush();

    expect(more().getAttribute("icon")).toBe("i-ph-dots-three-bold");
    expect(more().hasAttribute("aria-busy")).toBe(false);
    expect(runtime.toasts).toEqual([
      { color: "success", title: "dms.mockup.export_pdf_done" },
    ]);
  });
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
    expect(runtime.pushes).toEqual([{ name: "demo" }]);
    expect(back().getAttribute("data-dms-mockup-back")).toBe("mockups");
  });

  it("links to the mockups on the Overview (fails when the Overview closes a page that is not open)", async () => {
    await mountBuilder({}, { name: "demo" });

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
    await mountBuilder({}, DEEP);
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
    await mountBuilder({}, DEEP);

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
    expect(runtime.pushes).toEqual([{ name: "demo" }]);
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

describe("the top bar over the Overview", () => {
  it("has no Preview and no width, since no page is on screen to preview, size or edit (fails when the Overview offers a page's tools)", async () => {
    ({ viewer } = await mountOverviewViewer(3, [], { name: "demo" }));

    expect(find("[data-dms-mockup-preview-toggle]")).toBeNull();
    expect(items()).toEqual([
      HEALTH_ITEM,
      MENU_ITEM.history,
      MENU_ITEM.exportPdf,
      MENU_ITEM.ownAgent,
      MENU_ITEM.shortcuts,
    ]);
  });
});
