// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_POST_MAX_WAIT_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupWorkbench";
import { fakeDesign, type FakeDesign } from "./helpers/mockup-design-backend";
import type { FakeSystem } from "./helpers/mockup-design-systems";
import {
  flush,
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { UColorPicker } from "./helpers/mockup-ui-stand-ins";

const K = "dms.mockup.design_system";
const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };
const INSPECTOR = "[data-dms-design-inspector]";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !done(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flush();
  }
  if (!done()) throw new Error("the condition never held");
  await settle();
}

async function mount(
  named?: string,
  design: FakeDesign = fakeDesign({
    theme: { brand: { logo: { default: { light: "brand/mark.svg" } } } },
    tokens: { base: {}, light: {}, dark: {} },
  }),
): Promise<FakeDesign> {
  design.systems = [DEFAULT, SUMMER];
  runtime = stubMockupRuntime({
    design,
    ...(named && { spec: { ...mockupSpec(), design: named } }),
  });
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  return design;
}

async function openDesign(): Promise<void> {
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
}

function inspector(selector: string): HTMLElement | null {
  return find(`${INSPECTOR} ${selector}`);
}

function designWrites(): string[] {
  return runtime.authFetch.mock.calls
    .filter(([url]) => url.startsWith("/api/mockup-design"))
    .map(([url, init]) => `${init?.method ?? "GET"} ${url}`)
    .filter((request) => !request.startsWith("GET"))
    .filter((request) => !/\/(?:palette|preview)/u.test(request));
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("where the Design system mode says changes go", () => {
  it("names the folder of the system read, with no draft wording while the mockup holds no draft, even when the project's edits setting says draft (fails when the status or the notice speak of a draft the write never made)", async () => {
    const editsInDrafts = (): FakeDesign => {
      const design = fakeDesign();
      design.drafts = true;
      return design;
    };
    await mount("summer", editsInDrafts());
    await openDesign();

    const status = () => find("[data-dms-design-status]")?.textContent?.trim();
    expect(status()).toBe(`${K}.source design-systems/summer/`);
    expect(find("[data-dms-design-draft-notice]")).toBeNull();

    viewer.unmount();
    await mount(undefined, editsInDrafts());
    await openDesign();

    expect(status()).toBe(`${K}.source design/`);
    expect(find("[data-dms-design-draft-notice]")).toBeNull();
  });
});

describe("the header of the Design system inspector", () => {
  it("names the system read with its version and a ★ badge on the platform's alone (fails when the header names the brand, drops the version, or badges every system)", async () => {
    await mount();
    await openDesign();

    expect(
      inspector("[data-dms-design-system-name]")?.textContent?.trim(),
    ).toBe("default");
    expect(
      inspector("[data-dms-design-system-version]")?.textContent?.trim(),
    ).toBe("v1");
    expect(
      inspector("[data-dms-design-system-platform]")?.textContent,
    ).toContain(`${K}.platform`);

    viewer.unmount();
    await mount("summer");
    await openDesign();

    expect(
      inspector("[data-dms-design-system-name]")?.textContent?.trim(),
    ).toBe("summer");
    expect(inspector("[data-dms-design-system-platform]")).toBeNull();
  });

  it("says every change is live on the platform system only (fails when the notice shows on a system the dashboard does not draw)", async () => {
    await mount();
    await openDesign();
    expect(inspector("[data-dms-design-live]")?.textContent?.trim()).toBe(
      `${K}.live_notice`,
    );

    viewer.unmount();
    await mount("summer");
    await openDesign();

    expect(inspector("[data-dms-design-live]")).toBeNull();
  });

  it("keeps one History button, which the design system's history panel answers, and offers Duplicate (fails when a second History button is added)", async () => {
    await mount();
    await openDesign();

    expect(findAll(`${INSPECTOR} [data-dms-design-history-open]`)).toHaveLength(
      1,
    );
    expect(inspector("[data-dms-design-duplicate]")).not.toBeNull();
  });

  it("copies the system read from the inspector, under its own name, and picks the copy (fails when the copy is blank or not picked)", async () => {
    const design = await mount("summer");
    await openDesign();

    inspector("[data-dms-design-duplicate]")?.click();
    await until(() => runtime.file.spec.design === "summer-2");

    expect(design.made).toEqual([{ name: "summer", from: "summer" }]);
  });
});

describe("making a system the platform's", () => {
  it("offers Set as platform on a system that is not the platform's and not on the platform's (fails when the platform system offers to become itself)", async () => {
    await mount();
    await openDesign();
    expect(inspector("[data-dms-design-set-platform]")).toBeNull();

    viewer.unmount();
    await mount("summer");
    await openDesign();

    expect(inspector("[data-dms-design-set-platform]")).not.toBeNull();
  });

  it("asks first that the real dashboard changes for every user, and sends nothing while it is asked or cancelled (fails when the click moves the platform without the confirmation)", async () => {
    const design = await mount("summer");
    await openDesign();

    inspector("[data-dms-design-set-platform]")?.click();
    await settle();

    expect(
      find("[data-dms-design-platform-confirm]")?.textContent?.trim(),
    ).toBe(`${K}.platform_confirm_description summer`);
    expect(designWrites()).toEqual([]);

    find("[data-dms-design-platform-cancel]")?.click();
    await settle();

    expect(find("[data-dms-design-platform-confirm]")).toBeNull();
    expect(designWrites()).toEqual([]);
    expect(design.moved).toEqual([]);
  });

  it("moves the platform once confirmed, then draws the system as the platform's everywhere (fails when the confirm sends nothing, sends twice, or leaves the old platform's badge)", async () => {
    const design = await mount("summer");
    await openDesign();

    inspector("[data-dms-design-set-platform]")?.click();
    await settle();
    find("[data-dms-design-platform-set]")?.click();
    await until(() => design.moved.length > 0);

    expect(designWrites()).toEqual(["PUT /api/mockup-design/platform"]);
    expect(design.moved).toEqual(["summer"]);
    expect(find("[data-dms-design-platform-confirm]")).toBeNull();
    expect(inspector("[data-dms-design-system-platform]")).not.toBeNull();
    expect(inspector("[data-dms-design-live]")).not.toBeNull();
    expect(inspector("[data-dms-design-set-platform]")).toBeNull();
    expect(
      find("[data-dms-design-chip] [data-dms-design-chip-star]"),
    ).not.toBeNull();
    expect(
      find(
        '[data-dms-design-system-row="default"] [data-dms-design-system-platform]',
      ),
    ).toBeNull();
  });
});

describe("what the page previews draw of a system", () => {
  async function waitPosts(): Promise<void> {
    await new Promise((resolve) =>
      setTimeout(resolve, PREVIEW_POST_MAX_WAIT_MS),
    );
    await settle();
  }

  const sentAssets = () =>
    viewer.posted
      .filter((message) => message.type === "variables")
      .map((message) => message.variables.assets);

  it("sends the faces and logos of the system's own files when it is not the platform's (fails when a system's fonts and logos are left to the dashboard's stylesheet)", async () => {
    await mount("summer");
    await waitPosts();

    expect(sentAssets().at(-1)).toEqual({
      faces: "/@dms-design/systems/summer/faces.css?v=v1",
      logo: {
        default: {
          light: "/@dms-design/systems/summer/brand/mark.svg",
          dark: "/@dms-design/systems/summer/brand/mark.svg",
        },
        collapsed: {
          light: "/@dms-design/systems/summer/brand/mark.svg",
          dark: "/@dms-design/systems/summer/brand/mark.svg",
        },
      },
    });
  });

  it("sends no files for the platform system, which the dashboard's stylesheet draws (fails when the platform system's files are served twice)", async () => {
    await mount();
    await waitPosts();

    expect(sentAssets().filter(Boolean)).toEqual([]);
  });

  it("moves the previews to the files of the system picked, over the one they drew (fails when a pick leaves the previous system's files)", async () => {
    await mount();
    await waitPosts();

    find('[data-dms-design-system-row="summer"]')?.click();
    await until(() => runtime.file.spec.design === "summer");
    await waitPosts();

    expect(sentAssets().at(-1)?.faces).toBe(
      "/@dms-design/systems/summer/faces.css?v=v1",
    );
  });
});

describe("the design history of the editor across a pick", () => {
  async function pickViolet(): Promise<void> {
    find('[data-dms-design-role-row="primary"] button[aria-expanded]')?.click();
    await settle();
    find(
      '[data-dms-design-role-row="primary"] [data-dms-design-palette="violet"]',
    )?.click();
    await settle();
  }

  const undo = () =>
    find('[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]');

  it("names the mockup in a write, and drops the undo of a system once another is picked, so an undo never lands on it (fails when an unnamed write goes to design/, or the undo outlives the pick)", async () => {
    await mount();
    await openDesign();

    await pickViolet();

    expect(designWrites()).toEqual(["PATCH /api/mockup-design?mockup=demo"]);
    expect(undo()?.hasAttribute("disabled")).toBe(false);

    find('[data-dms-design-system-row="summer"]')?.click();
    await until(() => runtime.file.spec.design === "summer");

    expect(undo()?.hasAttribute("disabled")).toBe(true);
    expect(designWrites()).toEqual(["PATCH /api/mockup-design?mockup=demo"]);
  });
});
