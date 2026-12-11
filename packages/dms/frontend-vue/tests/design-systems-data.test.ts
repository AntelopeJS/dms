import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { useDesignSystem } from "../layers/dms-ui/app/entries/composables/block-preview/useDesignSystem";
import {
  PREVIEW_CHANNEL,
  parsePreviewMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import {
  type DesignDocument,
  type DesignSnapshot,
  parseCreatedSystem,
  parseDesignAnswer,
  parseSystems,
  systemFileUrl,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import { applyMockupEdit } from "../layers/dms-ui/app/entries/utils/mockupEdit";
import {
  fakeDesign,
  snapshotAnswer,
  type FakeDesign,
} from "./helpers/mockup-design-backend";
import { fakeDraftDesign } from "./helpers/mockup-design-drafts";
import { mockupSpec } from "./helpers/mockup-runtime";

const WITH_LOGO: DesignDocument = {
  theme: { brand: { logo: { default: { light: "brand/mark.svg" } } } },
  tokens: { base: {}, light: {}, dark: {} },
};

type Init = { method?: string; body?: unknown };

const SUMMER = { name: "summer", platform: false, seq: 3 };
const DEFAULT = { name: "default", platform: true, seq: 1 };

/** What `GET /api/mockup-design?mockup=demo` answers while mockup demo's spec names `reading`, parsed as the editor holds it. */
function snapshotReading(reading: string | undefined): DesignSnapshot {
  const design = fakeDesign(WITH_LOGO);
  design.systems = [DEFAULT, SUMMER];
  design.mockupDesign = reading;
  const answer = parseDesignAnswer(snapshotAnswer(design));
  if (!answer?.ok) throw new Error("the fake answered no design");
  return answer.data;
}

describe("what the design routes answer about named systems", () => {
  it("reads the system a mockup reads with its newest version number (fails when seq is dropped or the platform flag is not read)", () => {
    const snapshot = snapshotReading("summer");

    expect(snapshot.system).toEqual({
      name: "summer",
      platform: false,
      seq: 1,
    });
    expect(snapshotReading(undefined).system).toEqual(DEFAULT);
  });

  it("reads no system while the mockup holds a draft (fails when a draft is given the system of the project)", () => {
    const drafted = fakeDraftDesign();
    drafted.draft = drafted.document;

    const answer = parseDesignAnswer(
      drafted.answer("/api/mockup-design?mockup=demo"),
    );

    expect(answer?.ok && answer.data.system).toBeUndefined();
  });

  it("refuses an answer whose system has no numeric version (fails when a half-read system passes as one)", () => {
    const answer = snapshotAnswer(fakeDesign());
    const broken = {
      ...answer,
      data: { ...answer.data, system: { name: "default", platform: true } },
    };

    expect(parseDesignAnswer(broken)).toBeUndefined();
  });

  it("reads the list of systems, from the list route and from the platform move alike, and nothing from an answer that is not one (fails when a list is read from another shape)", () => {
    expect(parseSystems({ systems: [DEFAULT, SUMMER] })).toEqual([
      DEFAULT,
      SUMMER,
    ]);
    expect(parseSystems({ systems: [{ name: "x" }] })).toBeUndefined();
    expect(parseSystems({ ok: true })).toBeUndefined();
    expect(parseSystems(undefined)).toBeUndefined();
  });

  it("reads the system a create made under the name it got, and why one was refused (fails when the asked name is taken for the made one)", () => {
    expect(
      parseCreatedSystem({
        ok: true,
        data: { name: "demo-2", platform: false, seq: 1 },
      }),
    ).toEqual({ ok: true, data: { name: "demo-2", platform: false, seq: 1 } });
    expect(
      parseCreatedSystem({ ok: false, error: { code: "invalid" } }),
    ).toEqual({ ok: false, error: { code: "invalid" } });
    expect(parseCreatedSystem({ ok: true, data: {} })).toBeUndefined();
  });

  it("serves the files of a system under its own folder, beside the drafts' (fails when a system's files are asked of the draft path or lose the base)", () => {
    expect(systemFileUrl("/app/", "summer", "faces.css")).toBe(
      "/app/@dms-design/systems/summer/faces.css",
    );
    expect(systemFileUrl("/", "default", "brand/mark.svg")).toBe(
      "/@dms-design/systems/default/brand/mark.svg",
    );
  });
});

describe("the setDesign edit of a mockup's spec", () => {
  it("names the system in the spec's design field and keeps every other field (fails when it drops the pages or writes another field)", () => {
    const spec = { ...mockupSpec(), title: "Demo" };

    const { spec: edited } = applyMockupEdit(spec, {
      kind: "setDesign",
      design: "summer",
    });

    expect(edited).toEqual({ ...spec, design: "summer" });
  });

  it("answers the very spec when it already names that system, so a repeat is no edit and no write (fails when it copies the spec)", () => {
    const spec = { ...mockupSpec(), design: "summer" };

    expect(
      applyMockupEdit(spec, { kind: "setDesign", design: "summer" }).spec,
    ).toBe(spec);
  });
});

describe("the assets the preview frame takes", () => {
  interface SentAssets {
    faces?: string;
    logo?: { default?: { light: string; dark: string } };
  }
  const variablesWith = (assets: SentAssets) => ({
    channel: PREVIEW_CHANNEL,
    type: "variables",
    variables: { assets },
  });

  it("takes the fonts and logos of a system's served files as it takes a draft's, and no other path or origin (fails when the frame knows the drafts' URLs only, which drops every variable sent with a system's assets)", () => {
    const logo = systemFileUrl("/app/", "summer", "brand/mark.svg");
    const faces = `${systemFileUrl("/app/", "summer", "faces.css")}?v=v1`;
    const assets = { faces, logo: { default: { light: logo, dark: logo } } };

    expect(parsePreviewMessage(variablesWith(assets))).toEqual(
      variablesWith(assets),
    );
    expect(
      parsePreviewMessage(
        variablesWith({ faces: "/app/@dms-design/other/summer/faces.css" }),
      ),
    ).toBeUndefined();
    expect(
      parsePreviewMessage(
        variablesWith({
          faces: "https://evil.example/@dms-design/systems/summer/faces.css",
        }),
      ),
    ).toBeUndefined();
    expect(
      parsePreviewMessage(
        variablesWith({
          logo: {
            default: {
              light: "/@dms-design/systems/summer/fonts/x.woff2",
              dark: logo,
            },
          },
        }),
      ),
    ).toBeUndefined();
  });
});

describe("where the editor reads and writes, and where it draws fonts and logos from", () => {
  async function readOver(design: FakeDesign) {
    vi.stubGlobal("useAuthFetch", () => ({
      $authFetch: (url: string, init?: Init) =>
        Promise.resolve(structuredClone(design.answer(url, init))),
    }));
    const system = effectScope().run(() =>
      useDesignSystem({
        authFetch: useAuthFetch().$authFetch,
        logoUrl: () => "/project/mark.svg",
        mockup: "demo",
        base: "/",
        specDesign: () => undefined,
      }),
    );
    if (!system) throw new Error("the editor did not start");
    await system.load();
    return system;
  }

  function reading(named: string | undefined): FakeDesign {
    const design = fakeDesign(WITH_LOGO);
    design.systems = [DEFAULT, SUMMER];
    design.mockupDesign = named;
    return design;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the mockup in every read and every write, with or without a draft (fails when a direct write is sent unnamed, which the server writes to design/)", async () => {
    const direct = await readOver(reading("summer"));
    const drafted = fakeDraftDesign();
    drafted.draft = drafted.document;
    const draft = await readOver(drafted);

    expect(direct.query).toBe("?mockup=demo");
    expect(draft.query).toBe("?mockup=demo");
  });

  it("draws the fonts and logos of a system that is not the platform's from the system's served files (fails when they come from the dashboard's stylesheet or the draft path)", async () => {
    const summer = await readOver(reading("summer"));

    expect(summer.draftAssets.value).toEqual({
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
    expect(summer.logoUrl("default", "light")).toBe(
      "/@dms-design/systems/summer/brand/mark.svg",
    );
  });

  it("adds nothing for the platform system, whose fonts and logos the dashboard's stylesheet draws (fails when the platform system is served twice)", async () => {
    const platform = await readOver(reading(undefined));

    expect(platform.draftAssets.value).toBeUndefined();
    expect(platform.logoUrl("default", "light")).toBe("/project/mark.svg");
  });

  it("keeps drawing a draft's files from the draft path while a draft stands (fails when a draft is drawn from its system's files)", async () => {
    const drafted = fakeDraftDesign();
    drafted.draft = WITH_LOGO;
    const draft = await readOver(drafted);

    expect(draft.draftAssets.value?.faces).toMatch(
      /^\/@dms-design\/drafts\/demo\/faces\.css\?v=/,
    );
    expect(draft.logoUrl("default", "light")).toBe(
      "/@dms-design/drafts/demo/brand/mark.svg",
    );
  });
});
