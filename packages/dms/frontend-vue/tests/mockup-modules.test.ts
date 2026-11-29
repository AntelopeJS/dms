// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import type { MockupModule } from "../layers/dms-ui/app/entries/utils/mockup";
import { parseMockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const MAILING = {
  id: "mailing",
  title: "Mailing",
  package: "@antelopejs/dms-mailing",
  icon: "i-ph-envelope-simple",
  categories: [],
  pages: [],
};
const MEDIA = {
  id: "media",
  title: "Media",
  package: "@antelopejs/dms-media",
  icon: "i-ph-images",
  categories: [{ id: "library", title: "Library" }],
  pages: ["media-library"],
};
const FLEET = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  categories: [],
  pages: ["vehicles"],
};
const MODULES = [MAILING, FLEET, MEDIA];

/** A module of a state, each field as a test breaks it. */
type ModuleInput = Partial<Record<keyof MockupModule, JsonValue>>;

let viewer: MountedViewer;

const strip = () =>
  viewer.host.querySelector<HTMLElement>("[data-dms-mockup-modules]");
const chips = () => [
  ...viewer.host.querySelectorAll<HTMLElement>("[data-dms-mockup-module]"),
];

async function open(modules?: typeof MODULES): Promise<void> {
  stubMockupRuntime({ spec: mockupSpec(), blocks: [] });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState({ modules }));
  await viewer.say({ type: "ready" });
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the mockup's modules strip", () => {
  it("lists each module that has a package with its icon and its package, in the spec's order, outside the edit mode, and none the spec defines itself (fails when a module is dropped, reordered, shows no icon or a spec module joins the strip)", async () => {
    await open(MODULES);

    expect(strip()?.textContent).toContain("dms.mockup.modules");
    expect(chips().map((chip) => chip.dataset.dmsMockupModule)).toEqual([
      "mailing",
      "media",
    ]);
    expect(chips().map((chip) => chip.title)).toEqual([
      "@antelopejs/dms-mailing",
      "@antelopejs/dms-media",
    ]);
    expect(chips().map((chip) => chip.textContent?.trim())).toEqual([
      "mailing",
      "media",
    ]);
  });

  it("draws nothing when the state lists no module (fails when an empty strip shows)", async () => {
    await open(undefined);

    expect(strip()).toBeNull();
  });

  it("draws nothing when no module has a package (fails when a spec's own module fills the strip)", async () => {
    await open([FLEET]);

    expect(strip()).toBeNull();
  });

  it("keeps a state whose modules read right, a spec's own module without a package included, and refuses one whose title, categories or pages are wrong (fails when the guard skips a field of the module)", () => {
    const parsed = (module: ModuleInput) =>
      parseMockupState({ ...mockupState(), modules: [module] });

    expect(
      parseMockupState(mockupState({ modules: MODULES }))?.modules,
    ).toEqual(MODULES);
    expect(parsed({ ...MEDIA, title: undefined })).toBeUndefined();
    expect(parsed({ ...MEDIA, package: 3 })).toBeUndefined();
    expect(parsed({ ...MEDIA, categories: undefined })).toBeUndefined();
    expect(
      parsed({ ...MEDIA, categories: [{ id: "library" }] }),
    ).toBeUndefined();
    expect(parsed({ ...MEDIA, pages: undefined })).toBeUndefined();
    expect(parsed({ ...MEDIA, pages: ["media-library", 4] })).toBeUndefined();
  });
});
