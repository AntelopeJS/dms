// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import type { FakeDesign } from "./helpers/mockup-design-backend";
import { fakeDesign } from "./helpers/mockup-design-backend";
import type { FakeSystem } from "./helpers/mockup-design-systems";
import {
  diagramReady,
  ENTITIES,
  mount as mountDatabase,
} from "./helpers/mockup-database";
import { mountTab, type MountedTab } from "./helpers/mockup-mode-canvas";
import {
  flush,
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
  type ViewerOptions,
} from "./helpers/mockup-runtime";
import { FAKE_PROJECT_DESIGN } from "./helpers/mockup-design-drafts";

const K = "dms.mockup.design_system";
const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };
const CHIP = "[data-dms-design-chip]";
const PANEL = "[data-dms-design-chip-panel]";

let runtime: MockupRuntime;
let viewer: MountedViewer;
let tab: MountedTab | undefined;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];
const row = (name: string) =>
  find(`${PANEL} [data-dms-design-system-row="${name}"]`);

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

/** Waits, a real clock, until `done`: the editor saves a spec some time after an edit. */
async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !done(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flush();
  }
  if (!done()) throw new Error("the condition never held");
  await settle();
}

function designWith(systems: FakeSystem[] = [DEFAULT, SUMMER]): FakeDesign {
  const design = fakeDesign();
  design.systems = systems;
  return design;
}

async function mount(
  options: { design?: FakeDesign; named?: string } & ViewerOptions = {},
): Promise<void> {
  const { design = designWith(), named, ...viewerOptions } = options;
  runtime = stubMockupRuntime({
    design,
    ...(named && { spec: { ...mockupSpec(), design: named } }),
  });
  viewer = await mountViewer({}, viewerOptions);
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
}

/** The requests of the editor to the design routes, as `METHOD url`. */
function designRequests(): string[] {
  return runtime.authFetch.mock.calls
    .filter(([url]) => url.startsWith("/api/mockup-design"))
    .map(([url, init]) => `${init?.method ?? "GET"} ${url}`);
}

afterEach(() => {
  tab?.unmount();
  tab = undefined;
  viewer?.unmount();
  vi.unstubAllGlobals();
});

describe("the design system chip on each tab", () => {
  const named = (chip: HTMLElement | null | undefined) => ({
    name: chip
      ?.querySelector("[data-dms-design-chip-name]")
      ?.textContent?.trim(),
    star: !!chip?.querySelector("[data-dms-design-chip-star]"),
  });

  it("shows the name of the system the mockup reads and a ★ when it is the platform's on Pages (fails when the chip prints no name or star)", async () => {
    await mount();

    const chip = find(
      '[data-dms-mockup-mode-view="pages"] [data-dms-design-chip]',
    );

    expect(named(chip)).toEqual({ name: "default", star: true });
  });

  it.each(["components", "design"] as const)(
    "shows the name of the system the mockup reads and a ★ when it is the platform's on %s (fails when the chip stays on Pages)",
    async (name) => {
      tab = await mountTab("components", undefined, undefined, (design) => {
        design.systems = [DEFAULT, SUMMER];
      });
      await tab.open(name);

      const chip = tab.find(
        `[data-dms-mockup-mode-view="${name}"] [data-dms-design-chip]`,
      );

      expect(named(chip)).toEqual({ name: "default", star: true });
    },
  );

  it("shows the system the spec names, with no ★ when it is not the platform's (fails when the chip always reads the platform system)", async () => {
    await mount({ named: "summer" });

    expect(named(find(CHIP))).toEqual({ name: "summer", star: false });
  });

  it("shows in the viewer's toolbar over the explorer's diagram, beside the canvas scheme (fails when the Base de données overlay has no chip)", async () => {
    await mountDatabase({ entities: ENTITIES }, designWith());
    const host = document.body;
    host
      .querySelector<HTMLElement>(
        '[data-dms-mockup-view] [aria-label="dms.mockup.view_database"]',
      )
      ?.click();
    await diagramReady();
    await settle();

    const toolbar = '[data-dms-mockup-zoom-scope="database"]';
    const chip = host.querySelector<HTMLElement>(
      `${toolbar} [data-dms-design-chip]`,
    );
    expect(named(chip)).toEqual({ name: "default", star: true });
    expect(
      host.querySelector(`${toolbar} [data-dms-canvas-scheme]`),
    ).not.toBeNull();
  });

  it("draws the swatches of the system's primary, secondary and neutral beside its name (fails when the chip keeps a single primary dot)", async () => {
    await mount();

    const swatches = findAll(`${CHIP} [data-dms-design-chip-swatch]`).map(
      (swatch) => swatch.getAttribute("data-dms-design-chip-swatch"),
    );

    expect(swatches).toEqual(["primary", "secondary", "neutral"]);
  });
});

describe("the systems the popover lists", () => {
  it("lists each system with its version, a ★ Plateforme badge on the platform's, and a check on the one this mockup uses (fails when a row loses its version, the badge goes to every row, or the check sits on the platform's)", async () => {
    await mount({ named: "summer" });

    const rows = findAll(`${PANEL} [data-dms-design-system-row]`);

    expect(
      rows.map((each) => ({
        name: each.getAttribute("data-dms-design-system-row"),
        version: /v\d+/.exec(each.textContent ?? "")?.[0],
        platform:
          each.querySelector("[data-dms-design-system-platform]") !== null,
        used: each.querySelector("[data-dms-design-system-check]") !== null,
      })),
    ).toEqual([
      { name: "default", version: "v1", platform: true, used: false },
      { name: "summer", version: "v1", platform: false, used: true },
    ]);
    expect(
      row("default")?.querySelector("[data-dms-design-system-platform]")
        ?.textContent,
    ).toContain(`${K}.platform`);
  });

  it("asks the project for its systems when the popover is drawn (fails when the list is never read)", async () => {
    await mount();

    expect(designRequests()).toContain("GET /api/mockup-design/systems");
  });

  it("offers no editing: no colour field and no starting points in the chip (fails when the chip keeps the project-wide seed colour or the starts list)", async () => {
    await mount();

    expect(find(`${PANEL} [data-dms-design-seed]`)).toBeNull();
    expect(find(`${PANEL} [data-dms-design-starts]`)).toBeNull();
    expect(find(`${PANEL} [data-dms-design-open]`)).not.toBeNull();
  });
});

describe("picking a system for this mockup", () => {
  it("saves the spec with the system named, reads the design again from it, and asks no confirmation (fails when a pick needs a confirm, writes nothing to the spec, or leaves the design as it was)", async () => {
    await mount();
    expect(find(CHIP)?.textContent).toContain("default");

    row("summer")?.click();
    await until(() => runtime.file.spec.design === "summer");
    await until(() => find(CHIP)?.textContent?.includes("summer") === true);

    expect(runtime.file.spec.design).toBe("summer");
    expect(runtime.confirms.asked).toEqual([]);
    expect(find("[role=dialog]")).toBeNull();
    expect(
      row("summer")?.querySelector("[data-dms-design-system-check]"),
    ).not.toBeNull();
    expect(
      row("default")?.querySelector("[data-dms-design-system-check]"),
    ).toBeNull();
  });

  it("changes this mockup alone: no write to a system, and the platform stays where it was (fails when a pick moves the platform flag or edits a system)", async () => {
    const design = designWith();
    await mount({ design });

    row("summer")?.click();
    await until(() => runtime.file.spec.design === "summer");

    expect(
      designRequests().filter((request) => !request.startsWith("GET")),
    ).toEqual([]);
    expect(design.moved).toEqual([]);
    expect(design.systems?.find((system) => system.platform)?.name).toBe(
      "default",
    );
  });

  it("does nothing on the system this mockup already uses (fails when picking the checked row writes the spec again)", async () => {
    await mount();
    const version = runtime.file.version;

    row("default")?.click();
    await new Promise((resolve) => setTimeout(resolve, 250));
    await settle();

    expect(runtime.file.version).toBe(version);
    expect(runtime.file.spec.design).toBeUndefined();
  });
});

describe("making a system from the chip", () => {
  async function openNew(): Promise<void> {
    find(`${PANEL} [data-dms-design-system-new]`)?.click();
    await settle();
  }

  it("makes a blank system named after the mockup and picks it for this mockup (fails when the body names another system, carries a from, or the new system is not picked)", async () => {
    const design = designWith();
    await mount({ design });

    await openNew();
    find(`${PANEL} [data-dms-design-system-new-blank]`)?.click();
    await until(() => runtime.file.spec.design === "demo");

    expect(design.made).toEqual([{ name: "demo" }]);
    expect(runtime.file.spec.design).toBe("demo");
  });

  it("picks the name the server gave when the asked one was taken (fails when the client picks the name it asked for)", async () => {
    const design = designWith([
      DEFAULT,
      { name: "demo", platform: false, seq: 1 },
    ]);
    await mount({ design });

    await openNew();
    find(`${PANEL} [data-dms-design-system-new-blank]`)?.click();
    await until(() => runtime.file.spec.design === "demo-2");

    expect(design.made).toEqual([{ name: "demo" }]);
  });

  it("makes a blank system from a logo, picks it, and then starts the logo flow on it (fails when the logo flow starts before the new system is picked, or is never started)", async () => {
    const seen: unknown[] = [];
    const startConversation = vi.fn(() => {
      seen.push(runtime.file.spec.design);
    });
    const design = designWith();
    const assistant = { isAvailable: true, startConversation };
    await mount({ design, assistant });

    await openNew();
    find(`${PANEL} [data-dms-design-system-new-logo]`)?.click();
    await until(() => startConversation.mock.calls.length > 0);

    expect(design.made).toEqual([{ name: "demo" }]);
    expect(seen).toEqual(["demo"]);
    expect(startConversation).toHaveBeenCalledExactlyOnceWith(
      `${K}.logo_prompt demo`,
    );
  });

  it("copies the system this mockup reads under its own name and picks the copy (fails when the copy is made blank, from another system, or not picked)", async () => {
    const design = designWith();
    await mount({ design, named: "summer" });

    find(`${PANEL} [data-dms-design-system-duplicate]`)?.click();
    await until(() => runtime.file.spec.design === "summer-2");

    expect(design.made).toEqual([{ name: "summer", from: "summer" }]);
  });

  it("starts no logo flow when the system could not be made (fails when the assistant is asked for a system that does not exist)", async () => {
    const startConversation = vi.fn();
    const design = designWith();
    const assistant = { isAvailable: true, startConversation };
    await mount({ design, assistant });
    runtime.intercept((url, init) =>
      url === "/api/mockup-design/systems" && init?.method === "POST"
        ? Promise.resolve({ ok: false, error: { code: "invalid" } })
        : undefined,
    );

    await openNew();
    find(`${PANEL} [data-dms-design-system-new-logo]`)?.click();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(startConversation).not.toHaveBeenCalled();
    expect(runtime.file.spec.design).toBeUndefined();
    expect(defined(runtime.toasts.at(-1))).toMatchObject({ color: "error" });
  });
});

describe("the starting points of a start from the inspector name the mockup", () => {
  it("previews the DMS default over the folder this mockup reads (fails when a start is read over design/ whatever the mockup uses)", async () => {
    await mount({ named: "summer" });
    find(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
    )?.click();
    await settle();

    find('[data-dms-design-start="dms-default"]')?.click();
    await settle();

    expect(designRequests()).toContain(
      "POST /api/mockup-design/preview?mockup=demo",
    );
    expect(FAKE_PROJECT_DESIGN).toBeTruthy();
  });
});
