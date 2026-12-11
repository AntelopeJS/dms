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

/** Mounts the viewer on its Design system mode over a design system named `omnitec`, `platform` or not; with `system` false the read stands on no design system, as a draft's does. */
async function mount(platform = false, system = true): Promise<void> {
  const design = fakeDesign();
  history = fakeDesignHistory(design, "omnitec", platform);
  if (!system) design.system = undefined;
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

const boardName = () =>
  find("[data-dms-design-board] header h2")?.textContent?.trim();
const restores = () =>
  runtime.authFetch.mock.calls.filter(([url]) =>
    String(url).endsWith("/restore"),
  );

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the Design system mode: the History button", () => {
  it("is offered while the design read stands on a design system, and not while it reads a draft (fails when the button shows for a read with no system, which would list the history of nothing)", async () => {
    await mount(false, true);
    expect(find("[data-dms-design-history-open]")).not.toBeNull();
    viewer.unmount();
    vi.unstubAllGlobals();

    await mount(false, false);

    expect(find("[data-dms-design-inspector]")).not.toBeNull();
    expect(find("[data-dms-design-history-open]")).toBeNull();
  });

  it("swaps the inspector for the timeline titled with the system, with no Delete, and brings the inspector back on close (fails when the panel opens beside the inspector, the title misses the system, or a design version can be deleted)", async () => {
    await mount();

    await click("[data-dms-design-history-open]");

    expect(find("[data-dms-design-inspector]")).toBeNull();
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

    await click("[data-dms-mockup-history-close]");

    expect(find("[data-dms-mockup-history-panel]")).toBeNull();
    expect(find("[data-dms-design-inspector]")).not.toBeNull();
  });
});

describe("the Design system mode: Aperçu", () => {
  it("draws the version on the board under a banner that names it, and gives the written design back with Quitter l'aperçu (fails when the board keeps the written brand and logo, or the banner stays)", async () => {
    await mount();
    expect(boardName()).toBe("Omnitec Labs");
    await click("[data-dms-design-history-open]");

    await click('[data-dms-mockup-version-preview="1"]');

    expect(boardName()).toBe("Omnitec");
    expect(
      find('[data-dms-design-logo-image="default.light"]')?.getAttribute("src"),
    ).toBe(V1_LOGO);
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

    expect(boardName()).toBe("Omnitec Labs");
    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
  });

  it("draws the version in every page preview, and the written design again on leaving (fails when only the board follows the preview and the pages keep the written design)", async () => {
    await mount();
    await click("[data-dms-design-history-open]");
    const variables = previewVariablesOf(viewer);
    const wait = () => new Promise((resolve) => setTimeout(resolve, 250));
    expect(variables.value).toEqual({});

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
    await click("[data-dms-design-history-open]");
    await click('[data-dms-mockup-version-preview="2"]');
    expect(find("[data-dms-mockup-version-banner]")).not.toBeNull();

    await click("[data-dms-mockup-history-close]");

    expect(find("[data-dms-mockup-version-banner]")).toBeNull();
    expect(boardName()).toBe("Omnitec Labs");
  });

  it("closes the history, and ends the preview, when the editor leaves the Design system mode (fails when the pages keep drawing a version nothing shows any more)", async () => {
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

describe("the Design system mode: Restaurer", () => {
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
    expect(boardName()).toBe("Omnitec");
  });
});
