// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeDesign, type FakeDesign } from "./helpers/mockup-design-backend";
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

const K = "dms.mockup.design_system";
const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };
const INSPECTOR = "[data-dms-design-inspector]";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const { find, findAll, settle, openDesign } = designModeDriver(
  () => viewer.host,
);

async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !done(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
  }
  if (!done()) throw new Error("the condition never held");
  await settle();
}

async function mount(
  named: string | undefined,
  systems: FakeSystem[],
  setup: (design: FakeDesign) => void = () => undefined,
): Promise<FakeDesign> {
  const design = fakeDesign();
  design.systems = systems;
  setup(design);
  runtime = stubMockupRuntime({
    design,
    ...(named && { spec: { ...mockupSpec(), design: named } }),
  });
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
  return design;
}

const deleteEntry = () => find(`${INSPECTOR} [data-dms-design-delete]`);

const deletions = () =>
  runtime.authFetch.mock.calls
    .filter(([, init]) => init?.method === "DELETE")
    .map(([url]) => url);

async function askDelete(): Promise<void> {
  deleteEntry()?.click();
  await settle();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the Delete design system entry of the inspector's menu", () => {
  it("is offered on a system that is neither the platform's nor `default`, after Set as platform (fails when it is offered on the platform system, on `default`, or before Set as platform)", async () => {
    const offered = async (named: string, systems: FakeSystem[]) => {
      await mount(named, systems);
      const entry = deleteEntry();
      const before =
        find(
          `${INSPECTOR} [data-dms-design-set-platform]`,
        )?.compareDocumentPosition(entry ?? document.body) ?? 0;
      viewer.unmount();
      return { offered: entry !== null, after: Boolean(before & 4) };
    };
    const winter = { name: "winter", platform: true, seq: 2 };
    const demoted = { ...DEFAULT, platform: false };

    expect(await offered("summer", [DEFAULT, SUMMER])).toEqual({
      offered: true,
      after: true,
    });
    expect((await offered("winter", [demoted, winter])).offered).toBe(false);
    expect((await offered("default", [demoted, winter])).offered).toBe(false);
  });
});

describe("asking to delete a design system", () => {
  it("asks first, with the versions and logos it loses, and sends no delete until confirmed or after a cancel (fails when the click deletes at once, or the count is not the server's)", async () => {
    await mount("summer", [DEFAULT, SUMMER], (design) => {
      design.uses = { summer: { mockups: [], versions: 4 } };
    });

    await askDelete();

    expect(find("[data-dms-design-delete-confirm]")?.textContent?.trim()).toBe(
      `${K}.delete_confirm_description 4`,
    );
    expect(deletions()).toEqual([]);

    find("[data-dms-design-delete-cancel]")?.click();
    await settle();

    expect(find("[data-dms-design-delete-confirm]")).toBeNull();
    expect(deletions()).toEqual([]);
  });

  it("deletes the system once confirmed, after moving this mockup to the platform system, which the panel then shows (fails when the delete goes first, the panel keeps the deleted system, or the list keeps it)", async () => {
    const design = await mount("summer", [DEFAULT, SUMMER]);

    await askDelete();
    find("[data-dms-design-delete-run]")?.click();
    await until(() => design.deleted.length > 0);

    expect(runtime.file.spec.design).toBe("default");
    expect(deletions()).toEqual(["/api/mockup-design/systems/summer"]);
    expect(
      find(`${INSPECTOR} [data-dms-design-system-version]`)?.parentElement
        ?.textContent,
    ).toContain("default");
    expect(find("[data-dms-design-system-row='summer']")).toBeNull();
    expect(find("[data-dms-design-delete-confirm]")).toBeNull();
  });
});

describe("refusing to delete a design system other mockups use", () => {
  it("names each other mockup as a link to its Design system mode, leaves this one out, and sends no delete (fails when this mockup is listed, a link drops the mode, or the delete is sent anyway)", async () => {
    await mount("summer", [DEFAULT, SUMMER], (design) => {
      design.uses = {
        summer: { mockups: ["demo", "crm", "shop"], versions: 2 },
      };
    });

    await askDelete();

    expect(
      findAll("[data-dms-design-delete-mockup]").map((link) => ({
        name: link.textContent?.trim(),
        href: link.getAttribute("href"),
      })),
    ).toEqual([
      { name: "crm", href: "/mockup?name=crm&mode=design" },
      { name: "shop", href: "/mockup?name=shop&mode=design" },
    ]);
    expect(find("[data-dms-design-delete-run]")).toBeNull();
    expect(deletions()).toEqual([]);

    find("[data-dms-design-delete-cancel]")?.click();
    await settle();

    expect(find("[data-dms-design-delete-refused]")).toBeNull();
  });

  it("offers the confirmation when this mockup alone names the system (fails when this mockup blocks its own deletion)", async () => {
    await mount("summer", [DEFAULT, SUMMER], (design) => {
      design.uses = { summer: { mockups: ["demo"], versions: 2 } };
    });

    await askDelete();

    expect(find("[data-dms-design-delete-confirm]")).not.toBeNull();
    expect(find("[data-dms-design-delete-refused]")).toBeNull();
  });

  it("shows the refusal with the mockups the server names when one took the system after the confirmation, and leaves the system listed (fails when the race is a silent failure)", async () => {
    const design = await mount("summer", [DEFAULT, SUMMER], (fake) => {
      fake.blockedBy = ["crm"];
    });

    await askDelete();
    find("[data-dms-design-delete-run]")?.click();
    await until(() => design.deleted.length > 0);

    expect(
      findAll("[data-dms-design-delete-mockup]").map((link) =>
        link.textContent?.trim(),
      ),
    ).toEqual(["crm"]);
    expect(design.systems?.map(({ name }) => name)).toEqual([
      "default",
      "summer",
    ]);
  });
});
