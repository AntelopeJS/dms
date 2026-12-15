// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import { designModeDriver } from "./helpers/mockup-design-mode";
import type { FakeSystem } from "./helpers/mockup-design-systems";
import {
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { UColorPicker } from "./helpers/mockup-ui-stand-ins";

const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };
const SELECT = "[data-dms-design-inspector] [data-dms-design-system-select]";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const { find, findAll, settle, openDesign } = designModeDriver(
  () => viewer.host,
);

async function mount(named?: string): Promise<void> {
  const design = fakeDesign();
  design.systems = [DEFAULT, SUMMER];
  runtime = stubMockupRuntime({
    design,
    ...(named && { spec: { ...mockupSpec(), design: named } }),
  });
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
}

const trigger = () =>
  find("[data-dms-design-inspector] [data-dms-design-system-version]")
    ?.parentElement;

async function pick(name: string): Promise<void> {
  const select = find(SELECT);
  if (!(select instanceof HTMLSelectElement)) throw new Error("no select");
  select.value = name;
  select.dispatchEvent(new Event("change"));
  await settle();
}

async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !done(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
  }
  if (!done()) throw new Error("the condition never held");
  await settle();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the design system switcher at the top of the panel", () => {
  it("shows the system read: its primary colour, name and version, and a ★ on the platform's alone (fails when the swatch is not the primary's, the version is the list's rather than the reading's, or the ★ goes to every system)", async () => {
    await mount("summer");
    const primary = find('[data-dms-design-chip-swatch="primary"]')?.style
      .background;

    expect(primary).toBeTruthy();
    expect(
      trigger()?.querySelector<HTMLElement>("[data-dms-design-system-swatch]")
        ?.style.background,
    ).toBe(primary);
    expect(trigger()?.textContent).toContain("summer");
    expect(trigger()?.textContent).toContain("v1");
    expect(
      trigger()?.querySelector("[data-dms-design-system-platform]"),
    ).toBeNull();

    viewer.unmount();
    await mount();

    expect(trigger()?.textContent).toContain("default");
    expect(
      trigger()?.querySelector("[data-dms-design-system-platform]"),
    ).not.toBeNull();
  });

  it("lists the systems the toolbar chip lists, in its order (fails when a system is missing, or the list is read from another source)", async () => {
    await mount("summer");

    expect(
      findAll(`${SELECT} option`).map((option) => option.textContent),
    ).toEqual(["default", "summer"]);
    expect(runtime.authFetch.mock.calls.map(([url]) => url)).toContain(
      "/api/mockup-design/systems",
    );
  });

  it("saves the spec with the system picked, as the chip's rows do, and writes to no system (fails when a pick moves the platform or edits a system, or the picked system is not named in the spec)", async () => {
    await mount();

    await pick("summer");
    await until(() => runtime.file.spec.design === "summer");

    expect(
      runtime.authFetch.mock.calls.filter(
        ([url, init]) =>
          url.startsWith("/api/mockup-design") &&
          !/\/(?:palette|preview)/u.test(url) &&
          init?.method !== undefined &&
          init.method !== "GET",
      ),
    ).toEqual([]);
    expect(trigger()?.textContent).toContain("summer");
  });

  it("does nothing on the system this mockup already reads (fails when picking it saves the spec again)", async () => {
    await mount();
    const version = runtime.file.version;

    await pick("default");
    await new Promise((resolve) => setTimeout(resolve, 250));
    await settle();

    expect(runtime.file.version).toBe(version);
    expect(runtime.file.spec.design).toBeUndefined();
  });
});
