// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import {
  fakeDesignHistory,
  type FakeDesignHistory,
  V1_LOGO,
  WRITTEN_VARIABLES,
} from "./helpers/mockup-design-versions";
import { previewVariablesOf } from "./helpers/mockup-workbench";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let runtime: MockupRuntime;
let viewer: MountedViewer;
let history: FakeDesignHistory;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await settle();
}

async function mount(platform = false): Promise<void> {
  const design = fakeDesign();
  history = fakeDesignHistory(design, "omnitec", platform);
  runtime = stubMockupRuntime({ design });
  runtime.intercept(history.answer);
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await click(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  );
}

const RIGHT_DRAWER =
  '[data-dms-mockup-mode-view="design"] [data-dms-drawer="right"]';
const RIGHT_RAIL = `${RIGHT_DRAWER} [data-dms-drawer-rail-label]`;
const boardName = () =>
  find("[data-dms-design-board] header h2")?.textContent?.trim();
const boardLogo = () =>
  find('[data-dms-design-logo-image="default.light"]')?.getAttribute("src");
const restores = () =>
  runtime.authFetch.mock.calls.filter(([url]) =>
    String(url).endsWith("/restore"),
  );

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the Design system tab: the History button", () => {
  it("is offered in the menu of the settings panel of the design system the mockup uses (fails when the menu leaves out the button, which puts the system's versions out of reach)", async () => {
    await mount();

    expect(
      find("[data-dms-design-inspector] [data-dms-design-menu]"),
    ).not.toBeNull();
    expect(
      find("[data-dms-design-menu] [data-dms-design-history-open]"),
    ).not.toBeNull();
  });

  it("opens the timeline titled with the system, floating at the canvas's left corner, with no Delete, leaves the component inspector at the right under its own rail and the settings panel at the left, and closes from its ✕ (fails when the history opens in a drawer, takes the inspector or its rail, the title misses the system, or a design version can be deleted)", async () => {
    await mount();
    expect(find(RIGHT_RAIL)?.textContent?.trim()).toBe("DMS.MOCKUP.INSPECTOR");
    expect(find("[data-dms-components-inspector]")).not.toBeNull();

    await click("[data-dms-design-history-open]");

    expect(find("[data-dms-components-inspector]")).not.toBeNull();
    expect(find("[data-dms-design-inspector]")).not.toBeNull();
    const panel = find("[data-dms-mockup-history-panel]");
    expect(panel?.getAttribute("data-dms-floating-panel")).toBe("left");
    expect(panel?.closest("[data-dms-drawer]")).toBeNull();
    expect(find(RIGHT_RAIL)?.textContent?.trim()).toBe("DMS.MOCKUP.INSPECTOR");
    expect(find("[data-dms-mockup-history-panel] h2")?.textContent).toContain(
      "dms.mockup.design_system.history_title omnitec",
    );
    expect(
      findAll("[data-dms-mockup-version]").map(
        (row) => row.dataset.dmsMockupVersion,
      ),
    ).toEqual(["3", "2", "1"]);
    expect(findAll("[data-dms-mockup-version-delete]")).toEqual([]);
    expect(findAll("[data-dms-mockup-version-preview]")).toHaveLength(2);

    await click("[data-dms-floating-panel-close]");

    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(find("[data-dms-components-inspector]")).not.toBeNull();
    expect(find(RIGHT_RAIL)?.textContent?.trim()).toBe("DMS.MOCKUP.INSPECTOR");
  });
});

describe("the Design system tab: the floating panels", () => {
  it("closes Health when the history opens and the history when Health opens, one floating panel at a time (fails when the two panels float together)", async () => {
    await mount();
    await click("[data-dms-design-history-open]");
    expect(find("[data-dms-mockup-history-panel]")).not.toBeNull();

    await click("[data-dms-mockup-health]");
    expect(find("[data-dms-mockup-health-panel]")).not.toBeNull();
    expect(find("[data-dms-mockup-history-panel]")).toBeNull();

    await click("[data-dms-design-history-open]");
    expect(find("[data-dms-mockup-history-panel]")).not.toBeNull();
    expect(find("[data-dms-mockup-health-panel]")).toBeNull();
  });

  it("closes the history on Escape, which ends the preview it was drawing (fails when Escape leaves the history open, or ends only the preview)", async () => {
    await mount();
    await click("[data-dms-design-history-open]");
    await click('[data-dms-mockup-version-preview="1"]');
    expect(boardLogo()).toBe(V1_LOGO);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await settle();

    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(boardLogo()).not.toBe(V1_LOGO);
  });

  it("floats below the banner of the version being previewed, and over the canvas's top again once the preview ends (fails when the panel covers the banner's message)", async () => {
    await mount();
    await click("[data-dms-design-history-open]");
    const panel = () => find("[data-dms-mockup-history-panel]");
    expect(panel()?.classList.contains("top-3")).toBe(true);

    await click('[data-dms-mockup-version-preview="1"]');
    expect(find("[data-dms-mockup-version-banner]")).not.toBeNull();
    expect(panel()?.classList.contains("top-12")).toBe(true);
    expect(panel()?.classList.contains("top-3")).toBe(false);

    await click("[data-dms-mockup-back-to-current]");
    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
    expect(panel()?.classList.contains("top-3")).toBe(true);
  });

  it("names the settings menu's history entry Hide history while it is open, and hides it from there (fails when the entry only ever opens the history)", async () => {
    await mount();
    await click("[data-dms-design-menu-open]");
    await click("[data-dms-design-history-open]");
    expect(find("[data-dms-mockup-history-panel]")).not.toBeNull();

    await click("[data-dms-design-menu-open]");
    expect(find("[data-dms-design-history-open]")?.textContent?.trim()).toBe(
      "dms.mockup.history_hide",
    );
    await click("[data-dms-design-history-open]");

    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
  });
});

describe("the Design system tab: Aperçu", () => {
  it("draws the version on the board under a banner that names it, and gives the written design back with Quitter l'aperçu (fails when the board keeps the written logo, or the banner stays)", async () => {
    await mount();
    const written = boardLogo();
    expect(written).not.toBe(V1_LOGO);
    expect(boardName()).toBe("omnitec");
    await click("[data-dms-design-history-open]");

    await click('[data-dms-mockup-version-preview="1"]');

    expect(boardLogo()).toBe(V1_LOGO);
    expect(boardName()).toBe("omnitec");
    const banner = find("[data-dms-mockup-version-banner]");
    expect(banner?.textContent).toContain(
      "dms.mockup.design_system.history_viewing 1,",
    );
    expect(banner?.textContent).toContain(
      "dms.mockup.design_system.history_leave",
    );
    expect(
      find('[data-dms-mockup-version-previewing="true"]')?.dataset
        .dmsMockupVersion,
    ).toBe("1");

    await click("[data-dms-mockup-back-to-current]");

    expect(boardLogo()).toBe(written);
    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
  });

  it("draws the version in every page preview, and the written design again on leaving (fails when only the board follows the preview and the pages keep the written design)", async () => {
    await mount();
    await click("[data-dms-design-history-open]");
    const variables = previewVariablesOf(viewer);
    const wait = () => new Promise((resolve) => setTimeout(resolve, 250));
    expect(variables.value).toEqual(WRITTEN_VARIABLES);

    await click('[data-dms-mockup-version-preview="1"]');
    await wait();

    expect(variables.value).toMatchObject({
      light: { "--ui-color-primary-500": "#4dd9e6" },
      assets: { logo: { default: { light: V1_LOGO } } },
    });

    await click("[data-dms-mockup-back-to-current]");
    await wait();

    expect(variables.value).toEqual(WRITTEN_VARIABLES);
  });

  it("goes back to the inspector's design with the written design when the panel closes (fails when closing the panel leaves the banner and the old version on the canvas)", async () => {
    await mount();
    const written = boardLogo();
    await click("[data-dms-design-history-open]");
    await click('[data-dms-mockup-version-preview="1"]');
    expect(find("[data-dms-mockup-version-banner]")).not.toBeNull();
    expect(boardLogo()).toBe(V1_LOGO);

    await click("[data-dms-floating-panel-close]");

    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
    expect(boardLogo()).toBe(written);
  });

  it("closes the history, and ends the preview, when the editor leaves the Design system tab (fails when the pages keep drawing a version nothing shows any more)", async () => {
    await mount();
    await click("[data-dms-design-history-open]");
    await click('[data-dms-mockup-version-preview="1"]');
    const variables = previewVariablesOf(viewer);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(variables.value).not.toEqual({});

    await click(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.view_pages"]',
    );
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(variables.value).toEqual(WRITTEN_VARIABLES);
    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
  });
});

describe("the Design system tab: Restaurer", () => {
  it("restores at once on a system that is not the platform's, from the list and from the banner (fails when it asks first for a system that only adds a version)", async () => {
    await mount(false);
    await click("[data-dms-design-history-open]");

    await click('[data-dms-mockup-version-restore="2"]');

    expect(find("[role=dialog]")).toBeNull();
    expect(restores().map(([url]) => url)).toEqual([
      "/api/mockup-design/systems/omnitec/history/2/restore",
    ]);
    expect(runtime.toasts).toContainEqual(
      expect.objectContaining({
        title: "dms.mockup.design_system.history_restored 2,4",
      }),
    );
    expect(history.versions[0]?.seq).toBe(4);

    await click('[data-dms-mockup-version-preview="1"]');
    await click("[data-dms-mockup-restore]");

    expect(restores()).toHaveLength(2);
  });

  it("asks first on the platform's system, with the number the new version gets and the system's name, and restores once confirmed (fails when the real dashboard changes with no question, or the dialog misnames the new version)", async () => {
    await mount(true);
    await click("[data-dms-design-history-open]");
    await click('[data-dms-mockup-version-preview="1"]');

    await click("[data-dms-mockup-restore]");

    expect(find("[role=dialog]")?.getAttribute("aria-label")).toBe(
      "dms.mockup.design_system.history_restore_title 1",
    );
    expect(find("[data-dms-design-restore-body]")?.textContent?.trim()).toBe(
      "dms.mockup.design_system.history_restore_body 1,4,omnitec",
    );
    expect(restores()).toHaveLength(0);

    await click("[data-dms-design-restore-cancel]");

    expect(find("[role=dialog]")).toBeNull();
    expect(restores()).toHaveLength(0);
    expect(find("[data-dms-mockup-version-banner]")).not.toBeNull();

    await click('[data-dms-mockup-version-restore="2"]');
    expect(find("[role=dialog]")?.getAttribute("aria-label")).toBe(
      "dms.mockup.design_system.history_restore_title 2",
    );
    await click("[data-dms-design-restore-confirm]");

    expect(restores().map(([url]) => url)).toEqual([
      "/api/mockup-design/systems/omnitec/history/2/restore",
    ]);
    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
  });
});
