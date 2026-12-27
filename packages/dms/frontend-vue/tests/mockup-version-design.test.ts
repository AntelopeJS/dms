// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import {
  fakeDesignHistory,
  type FakeDesignHistory,
  V1_LOGO,
  WRITTEN_VARIABLES,
} from "./helpers/mockup-design-versions";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { previewVariablesOf } from "./helpers/mockup-workbench";

const HISTORY_URL = "/api/mockup/demo/history";
const DESIGN_READ = "/api/mockup-design?mockup=demo";
const DESIGN_ROUTE = "/api/mockup-design/systems/omnitec/history/1";

interface UsedDesign {
  system: string;
  seq: number;
  current: boolean;
  platform: boolean;
}

/** The design version a mockup version recorded: `seq` of `omnitec`, still the newest or not. */
const used = (seq: number, current: boolean, platform = false): UsedDesign => ({
  system: "omnitec",
  seq,
  current,
  platform,
});

function entry(seq: number, design?: UsedDesign) {
  return {
    seq,
    by: "you",
    comments: 0,
    summary: `Version ${seq}`,
    at: new Date(Date.now() - seq * 60_000).toISOString(),
    ...(design && { design }),
  };
}

let runtime: MockupRuntime;
let viewer: MountedViewer;
let designs: FakeDesignHistory;
let versions: ReturnType<typeof entry>[];

/** The state the fake backend serves for any version of the mockup. */
const PAST = mockupState({ revision: 0 });

async function mount(platform = false): Promise<void> {
  const design = fakeDesign();
  designs = fakeDesignHistory(design, "omnitec", platform);
  runtime = stubMockupRuntime({ design });
  runtime.intercept(designs.answer);
  runtime.intercept((url) => {
    if (url === HISTORY_URL) return Promise.resolve({ versions });
    if (url.endsWith("/restore")) {
      return Promise.resolve({ ok: true, digest: "d9" });
    }
    const one = /\/history\/(\d+)$/.exec(url);
    if (!one) return undefined;
    const found = versions.find(({ seq }) => seq === Number(one[1]));
    return Promise.resolve({
      ...found,
      spec: {},
      state: PAST,
      annotations: [],
    });
  });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState({ revision: 1 }));
  await viewer.say({ type: "ready" });
}

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await flush();
  await flush();
}

const settleVariables = () =>
  new Promise<void>((resolve) => setTimeout(resolve, 250));

async function openHistory(): Promise<void> {
  await click("[data-dms-mockup-history]");
}

const restoreCalls = () =>
  runtime.authFetch.mock.calls.filter(([url]) =>
    String(url).endsWith("/restore"),
  );
const designReads = () =>
  runtime.authFetch.mock.calls.filter(([url]) => url === DESIGN_READ).length;

beforeEach(() => {
  versions = [
    entry(4),
    entry(3, used(3, true)),
    entry(2),
    entry(1, used(1, false)),
  ];
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("a past mockup version drawn with its design version", () => {
  it("draws the pages with the design version it recorded, and with the written design again on leaving (fails when the pages keep the current design under an old version, or keep the old one after leaving)", async () => {
    await mount();
    await openHistory();
    const variables = previewVariablesOf(viewer);
    expect(variables.value).toEqual(WRITTEN_VARIABLES);

    await click('[data-dms-mockup-version-preview="1"]');
    await settleVariables();

    expect(designs.requests).toContain(`GET ${DESIGN_ROUTE}`);
    expect(variables.value).toMatchObject({
      light: { "--ui-color-primary-500": "#4dd9e6" },
      assets: { logo: { default: { light: V1_LOGO } } },
    });

    await click("[data-dms-mockup-back-to-current]");
    await settleVariables();

    expect(variables.value).toEqual(WRITTEN_VARIABLES);
  });

  it("lets go of the design version when the panel closes (fails when closing the history leaves the old design on the pages)", async () => {
    await mount();
    await openHistory();
    const variables = previewVariablesOf(viewer);
    await click('[data-dms-mockup-version-preview="1"]');
    await settleVariables();
    expect(variables.value).not.toEqual({});

    await click("[data-dms-floating-panel-close]");
    await settleVariables();

    expect(variables.value).toEqual(WRITTEN_VARIABLES);
  });

  it("keeps the design version through a visit to the Design system tab (fails when leaving the tab closes a design history that never opened, and the design drawn with it)", async () => {
    await mount();
    await openHistory();
    const variables = previewVariablesOf(viewer);
    await click('[data-dms-mockup-version-preview="1"]');
    await settleVariables();
    const past = { light: { "--ui-color-primary-500": "#4dd9e6" } };
    expect(variables.value).toMatchObject(past);

    for (const mode of ["mode_design", "view_pages"]) {
      await click(
        `[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${mode}"]`,
      );
      await settleVariables();
    }

    expect(find("[data-dms-mockup-back-to-current]")).not.toBeNull();
    expect(variables.value).toMatchObject(past);
  });

  it("draws nothing new for a version made with the design as it is now (fails when a version whose design version is the newest is drawn as a past design)", async () => {
    versions = [
      entry(4),
      entry(3, used(3, true)),
      entry(2),
      entry(1, used(3, true)),
    ];
    await mount();
    await openHistory();

    await click('[data-dms-mockup-version-preview="1"]');
    await settleVariables();

    expect(designs.requests).toContain(
      "GET /api/mockup-design/systems/omnitec/history/3",
    );
    expect(previewVariablesOf(viewer).value).toEqual(WRITTEN_VARIABLES);
  });

  it("asks the design routes nothing for a version that recorded no design version (fails when every preview reads a design history)", async () => {
    await mount();
    await openHistory();

    await click('[data-dms-mockup-version-preview="2"]');
    await settleVariables();

    expect(designs.requests).toEqual([]);
    expect(previewVariablesOf(viewer).value).toEqual(WRITTEN_VARIABLES);
  });
});

describe("restoring a mockup version with its design system", () => {
  const checkbox = () => {
    const found = find("[data-dms-mockup-restore-design]");
    return found instanceof HTMLInputElement ? found : null;
  };

  it("offers to restore the design system only for a version whose design version is no longer the newest (fails when a version made with the current design, or with none, asks about the design)", async () => {
    await mount();
    await openHistory();

    await click('[data-dms-mockup-version-restore="1"]');
    expect(checkbox()?.parentElement?.textContent).toBe(
      "dms.mockup.design_system.restore_design omnitec,1",
    );
    await click("[data-dms-mockup-restore-cancel]");

    for (const seq of [3, 2]) {
      await click(`[data-dms-mockup-version-restore="${seq}"]`);
      expect(find("[role=dialog]")).not.toBeNull();
      expect(checkbox()).toBeNull();
      await click("[data-dms-mockup-restore-cancel]");
    }
  });

  it("starts checked each time the dialog opens, even after it was unchecked and cancelled (fails when the choice sticks from one dialog to the next)", async () => {
    await mount();
    await openHistory();
    await click('[data-dms-mockup-version-restore="1"]');
    expect(checkbox()?.checked).toBe(true);

    await click("[data-dms-mockup-restore-design]");
    expect(checkbox()?.checked).toBe(false);
    await click("[data-dms-mockup-restore-cancel]");
    await click('[data-dms-mockup-version-restore="1"]');

    expect(checkbox()?.checked).toBe(true);
  });

  it("posts the design flag when the box is checked, and reads the design again once it landed (fails when a checked box restores the pages alone, or the design the viewer holds stays out of date)", async () => {
    await mount();
    await openHistory();
    const reads = designReads();
    await click('[data-dms-mockup-version-restore="1"]');

    await click("[data-dms-mockup-restore-confirm]");
    await settleVariables();

    expect(restoreCalls()).toEqual([
      [`${HISTORY_URL}/1/restore`, { method: "POST", body: { design: true } }],
    ]);
    expect(designReads()).toBe(reads + 1);
  });

  it("posts no body when the box is unchecked, and leaves the design as it is (fails when an unchecked box still restores the design system)", async () => {
    await mount();
    await openHistory();
    const reads = designReads();
    await click('[data-dms-mockup-version-restore="1"]');
    await click("[data-dms-mockup-restore-design]");

    await click("[data-dms-mockup-restore-confirm]");
    await settleVariables();

    expect(restoreCalls()).toEqual([
      [`${HISTORY_URL}/1/restore`, { method: "POST" }],
    ]);
    expect(designReads()).toBe(reads);
  });

  it("posts no body for a version with no design box to check, whatever the box held before (fails when the flag of an earlier dialog rides along)", async () => {
    await mount();
    await openHistory();

    await click('[data-dms-mockup-version-restore="2"]');
    await click("[data-dms-mockup-restore-confirm]");

    expect(restoreCalls()).toEqual([
      [`${HISTORY_URL}/2/restore`, { method: "POST" }],
    ]);
  });

  it("warns that the real dashboard changes for every user only while the platform's design system is to be restored (fails when the warning shows for another system, or stays once the box is unchecked)", async () => {
    versions = [entry(4), entry(1, used(1, false, true))];
    await mount(true);
    await openHistory();

    await click('[data-dms-mockup-version-restore="1"]');
    expect(find("[data-dms-mockup-restore-platform]")?.textContent).toBe(
      "dms.mockup.design_system.restore_design_platform omnitec",
    );

    await click("[data-dms-mockup-restore-design]");

    expect(find("[data-dms-mockup-restore-platform]")).toBeNull();
  });

  it("shows no warning for a system that is not the platform's", async () => {
    await mount(false);
    await openHistory();

    await click('[data-dms-mockup-version-restore="1"]');

    expect(checkbox()?.checked).toBe(true);
    expect(find("[data-dms-mockup-restore-platform]")).toBeNull();
  });
});
