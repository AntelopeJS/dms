import { describe, expect, it } from "vitest";
import { shallowRef } from "vue";
import { useDesignTarget } from "../layers/dms-ui/app/build/composables/block-preview/useDesignTarget";
import {
  type DesignDocument,
  type DesignSnapshot,
  parseCreatedSystem,
  parseDesignAnswer,
  parseSystems,
  systemFileUrl,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import { isPreviewDraftAssets } from "../layers/dms-ui/app/build/utils/blockPreviewVariables";
import { applyMockupEdit } from "../layers/dms-ui/app/entries/utils/mockupEdit";
import { defined } from "./helpers/defined";
import { fakeDesign, snapshotAnswer } from "./helpers/mockup-design-backend";
import { fakeDraftDesign } from "./helpers/mockup-design-drafts";
import { mockupSpec } from "./helpers/mockup-runtime";

const WITH_LOGO: DesignDocument = {
  theme: { brand: { logo: { default: { light: "brand/mark.svg" } } } },
  tokens: { base: {}, light: {}, dark: {} },
};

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
  it("takes the fonts and logos of a system's served files as it takes a draft's, and no other path or origin (fails when the frame knows the drafts' URLs only, which drops every variable sent with a system's assets)", () => {
    const logo = systemFileUrl("/app/", "summer", "brand/mark.svg");
    const faces = `${systemFileUrl("/app/", "summer", "faces.css")}?v=v1`;

    expect(
      isPreviewDraftAssets({
        faces,
        logo: { default: { light: logo, dark: logo } },
      }),
    ).toBe(true);
    expect(
      isPreviewDraftAssets({
        faces: "/app/@dms-design/other/summer/faces.css",
      }),
    ).toBe(false);
    expect(
      isPreviewDraftAssets({
        faces: "https://evil.example/@dms-design/systems/summer/faces.css",
      }),
    ).toBe(false);
    expect(
      isPreviewDraftAssets({
        logo: {
          default: {
            light: "/@dms-design/systems/summer/fonts/x.woff2",
            dark: logo,
          },
        },
      }),
    ).toBe(false);
  });
});

describe("where the editor reads and writes, and where it draws fonts and logos from", () => {
  function targetOver(snapshot: DesignSnapshot | undefined) {
    return useDesignTarget("demo", "/", shallowRef(snapshot));
  }

  it("names the mockup in every read and every write, with or without a draft (fails when a direct write is sent unnamed, which the server writes to design/)", () => {
    const direct = targetOver(snapshotReading("summer"));
    const drafted = fakeDraftDesign();
    drafted.draft = drafted.document;
    const parsed = parseDesignAnswer(
      drafted.answer("/api/mockup-design?mockup=demo"),
    );
    const draft = targetOver(parsed?.ok ? parsed.data : undefined);

    expect(direct.readQuery).toBe("?mockup=demo");
    expect(direct.writeQuery()).toBe("?mockup=demo");
    expect(draft.writeQuery()).toBe("?mockup=demo");
    expect(targetOver(undefined).writeQuery()).toBe("?mockup=demo");
  });

  it("draws the fonts and logos of a system that is not the platform's from the system's served files (fails when they come from the dashboard's stylesheet or the draft path)", () => {
    const summer = targetOver(snapshotReading("summer"));

    expect(summer.assets.value).toEqual({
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
    expect(summer.logoUrl("default", "light", "/project/mark.svg")).toBe(
      "/@dms-design/systems/summer/brand/mark.svg",
    );
  });

  it("adds nothing for the platform system, whose fonts and logos the dashboard's stylesheet draws (fails when the platform system is served twice)", () => {
    const platform = targetOver(snapshotReading(undefined));

    expect(platform.assets.value).toBeUndefined();
    expect(platform.logoUrl("default", "light", "/project/mark.svg")).toBe(
      "/project/mark.svg",
    );
  });

  it("keeps drawing a draft's files from the draft path while a draft stands (fails when a draft is drawn from its system's files)", () => {
    const drafted = fakeDraftDesign();
    drafted.draft = WITH_LOGO;
    const answer = parseDesignAnswer(
      drafted.answer("/api/mockup-design?mockup=demo"),
    );
    const target = targetOver(defined(answer?.ok ? answer.data : undefined));

    expect(target.assets.value?.faces).toMatch(
      /^\/@dms-design\/drafts\/demo\/faces\.css\?v=/,
    );
    expect(target.logoUrl("default", "light", "/project/mark.svg")).toBe(
      "/@dms-design/drafts/demo/brand/mark.svg",
    );
  });

  it("says where a write lands: the draft while one stands, else the system read (fails when a switch of system keeps the place)", () => {
    expect(targetOver(snapshotReading("summer")).place()).toBe("system:summer");
    expect(targetOver(snapshotReading(undefined)).place()).toBe(
      "system:default",
    );
    const drafted = fakeDraftDesign();
    drafted.draft = drafted.document;
    const answer = parseDesignAnswer(
      drafted.answer("/api/mockup-design?mockup=demo"),
    );
    expect(targetOver(answer?.ok ? answer.data : undefined).place()).toBe(
      "draft",
    );
  });
});
