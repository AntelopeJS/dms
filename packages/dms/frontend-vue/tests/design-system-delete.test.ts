import { afterEach, describe, expect, it, vi } from "vitest";
import { shallowRef } from "vue";
import {
  type DesignDocument,
  type DesignRefusal,
  type DesignSnapshot,
  parseDesignAnswer,
  parseSystemDeletion,
  parseSystemUses,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import { neutralPreset } from "../layers/dms-ui/app/entries/utils/designSystemView";
import { fakeDesign, snapshotAnswer } from "./helpers/mockup-design-backend";
import type { FakeSystem } from "./helpers/mockup-design-systems";
import { mockupSpec } from "./helpers/mockup-runtime";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  type DesignSystemsOptions,
  useDesignSystems,
} from "../layers/dms-ui/app/entries/composables/block-preview/useDesignSystems";

const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };
const WINTER: FakeSystem = { name: "winter", platform: false, seq: 2 };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("what the delete routes answer, read at the boundary", () => {
  it("reads the uses of a system and rejects an answer that is not one (fails when a missing versions count or a non-list of mockups is accepted)", () => {
    expect(parseSystemUses({ mockups: ["a", "b"], versions: 4 })).toEqual({
      mockups: ["a", "b"],
      versions: 4,
    });
    expect(parseSystemUses({ mockups: "a", versions: 4 })).toBeUndefined();
    expect(parseSystemUses({ mockups: [] })).toBeUndefined();
  });

  it("tells a deletion, the mockups blocking it and a plain refusal apart (fails when blockedBy is dropped from the refusal, or a refusal reads as a deletion)", () => {
    expect(
      parseSystemDeletion({ ok: true, data: { systems: [DEFAULT] } }),
    ).toEqual({ kind: "deleted", systems: [DEFAULT] });
    expect(
      parseSystemDeletion({
        ok: false,
        error: { code: "referential_integrity", blockedBy: ["a", "b"] },
      }),
    ).toEqual({ kind: "blocked", mockups: ["a", "b"] });
    expect(
      parseSystemDeletion({
        ok: false,
        error: { code: "unsupported", detail: "platform" },
      }),
    ).toEqual({
      kind: "refused",
      error: { code: "unsupported", detail: "platform" },
    });
    expect(parseSystemDeletion({ ok: true, data: {} })).toBeUndefined();
  });
});

function document(theme: DesignDocument["theme"]): DesignDocument {
  return { theme, tokens: { base: {}, light: {}, dark: {} } };
}

type NeutralSeed =
  | { color: string; shades?: Record<string, string> }
  | { palette: string; shades: Record<string, string> };

const seeds = (neutral: NeutralSeed) => ({
  $extensions: { "com.antelopejs.dms": { seeds: { neutral } } },
});

describe("the preset the neutral role stands on", () => {
  it("is the DMS default's when the project sets no neutral (fails when no document reads as a palette)", () => {
    expect(neutralPreset(undefined)).toEqual({ kind: "dms" });
    expect(neutralPreset(document({}))).toEqual({ kind: "dms" });
    expect(neutralPreset(document({ roles: { neutral: null } }))).toEqual({
      kind: "dms",
    });
  });

  it("is the palette the role points at (fails when a named palette reads as DMS)", () => {
    expect(neutralPreset(document({ roles: { neutral: "slate" } }))).toEqual({
      kind: "palette",
      name: "slate",
    });
  });

  it("stays the preset a palette was copied from once a shade was edited by hand, whose copy the role points at (fails when the copy's own name replaces the preset)", () => {
    const edited = document({
      roles: { neutral: "seed-neutral" },
      ...seeds({ palette: "zinc", shades: { "300": "#aabbcc" } }),
    });

    expect(neutralPreset(edited)).toEqual({ kind: "palette", name: "zinc" });
  });

  it("is a colour when the neutral was made from one typed in, with or without shades edited (fails when a typed colour reads as a palette or as DMS)", () => {
    const typed = document({
      roles: { neutral: "seed-neutral" },
      ...seeds({ color: "#778899" }),
    });
    const typedThenEdited = document({
      roles: { neutral: "seed-neutral" },
      ...seeds({ color: "#778899", shades: { "300": "#aabbcc" } }),
    });

    expect(neutralPreset(typed)).toEqual({ kind: "color" });
    expect(neutralPreset(typedThenEdited)).toEqual({ kind: "color" });
  });
});

interface Harness {
  options: DesignSystemsOptions;
  calls: string[];
  presented: DesignRefusal[];
}

function snapshotOf(system: FakeSystem): DesignSnapshot {
  const design = fakeDesign();
  design.system = system;
  const answer = parseDesignAnswer(snapshotAnswer(design));
  if (!answer?.ok) throw new Error("the fake design answered no snapshot");
  return answer.data;
}

function harness(
  reading: FakeSystem,
  answers: {
    list?: unknown;
    uses?: unknown;
    deletion?: unknown;
    selectLands?: boolean;
  } = {},
): Harness {
  const calls: string[] = [];
  const presented: DesignRefusal[] = [];
  const snapshot = shallowRef<DesignSnapshot | undefined>(snapshotOf(reading));
  const file = shallowRef<MockupSpecDocument | undefined>({
    ...mockupSpec(),
    design: reading.name,
  });
  vi.stubGlobal("useApiErrorPresenter", () => ({
    presentError: (error: DesignRefusal) => presented.push(error),
  }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (url: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (init?.method === "DELETE") return answers.deletion;
      return url.endsWith("/uses") ? answers.uses : answers.list;
    },
  }));
  const options: DesignSystemsOptions = {
    mockup: "demo",
    authFetch: useAuthFetch().$authFetch,
    design: {
      snapshot,
      load: async () => {
        const read = [DEFAULT, SUMMER, WINTER].find(
          ({ name }) => name === file.value?.design,
        );
        if (read) snapshot.value = snapshotOf(read);
        return true;
      },
    },
    editor: {
      file,
      saved: async () => undefined,
      apply: (edit) => {
        if (edit.kind !== "setDesign") return undefined;
        calls.push(`SELECT ${edit.design}`);
        if (answers.selectLands !== false && file.value) {
          file.value = { ...file.value, design: edit.design };
        }
        return undefined;
      },
    },
  };
  return { options, calls, presented };
}

const LEFT = { ok: true, data: { systems: [DEFAULT, WINTER] } };

describe("deleting a design system", () => {
  it("moves this mockup to the platform system first when it reads the one deleted, then deletes, then lists what is left (fails when the delete is sent before the switch, the switch is skipped, or the list is not the answer's)", async () => {
    const { options, calls } = harness(SUMMER, {
      list: { systems: [DEFAULT, SUMMER, WINTER] },
      deletion: LEFT,
    });
    const systems = useDesignSystems(options);
    await systems.load();

    const removal = await systems.remove("summer");

    expect(removal).toEqual({ kind: "deleted" });
    expect(calls).toEqual([
      "GET /api/mockup-design/systems",
      "SELECT default",
      "DELETE /api/mockup-design/systems/summer",
    ]);
    expect(systems.systems.value.map(({ name }) => name)).toEqual([
      "default",
      "winter",
    ]);
  });

  it("does not move this mockup when it deletes another system (fails when every delete switches to the platform)", async () => {
    const { options, calls } = harness(SUMMER, {
      list: { systems: [DEFAULT, SUMMER, WINTER] },
      deletion: { ok: true, data: { systems: [DEFAULT, SUMMER] } },
    });
    const systems = useDesignSystems(options);
    await systems.load();

    await systems.remove("winter");

    expect(calls).toEqual([
      "GET /api/mockup-design/systems",
      "DELETE /api/mockup-design/systems/winter",
    ]);
  });

  it("sends no delete when the mockup could not be moved off the system, and says it stayed (fails when the delete follows a switch that did not land)", async () => {
    const { options, calls } = harness(SUMMER, {
      list: { systems: [DEFAULT, SUMMER] },
      deletion: LEFT,
      selectLands: false,
    });
    const systems = useDesignSystems(options);
    await systems.load();

    const removal = await systems.remove("summer");

    expect(removal).toEqual({ kind: "kept" });
    expect(calls.filter((call) => call.startsWith("DELETE"))).toEqual([]);
    expect(systems.systems.value.map(({ name }) => name)).toContain("summer");
  });

  it("hands back the mockups that took the system meanwhile, keeps the list and presents no error (fails when blockedBy is lost or a block is shown as a failure)", async () => {
    const { options, presented } = harness(WINTER, {
      list: { systems: [DEFAULT, SUMMER, WINTER] },
      deletion: {
        ok: false,
        error: { code: "referential_integrity", blockedBy: ["crm", "shop"] },
      },
    });
    const systems = useDesignSystems(options);
    await systems.load();

    const removal = await systems.remove("summer");

    expect(removal).toEqual({ kind: "blocked", mockups: ["crm", "shop"] });
    expect(presented).toEqual([]);
    expect(systems.systems.value.map(({ name }) => name)).toContain("summer");
  });

  it("presents any other refusal and keeps the list (fails when the platform's refusal is swallowed)", async () => {
    const { options, presented } = harness(WINTER, {
      list: { systems: [DEFAULT, SUMMER, WINTER] },
      deletion: {
        ok: false,
        error: { code: "unsupported", detail: "platform" },
      },
    });
    const systems = useDesignSystems(options);
    await systems.load();

    const removal = await systems.remove("default");

    expect(removal).toEqual({ kind: "kept" });
    expect(presented).toEqual([{ code: "unsupported", detail: "platform" }]);
  });
});

describe("what deleting a design system loses", () => {
  it("lists the mockups that name it other than this one, and its versions (fails when this mockup blocks its own deletion)", async () => {
    const { options, calls } = harness(SUMMER, {
      uses: { mockups: ["demo", "crm"], versions: 5 },
    });

    expect(await useDesignSystems(options).uses("summer")).toEqual({
      mockups: ["crm"],
      versions: 5,
    });
    expect(calls).toEqual(["GET /api/mockup-design/systems/summer/uses"]);
  });

  it("answers nothing when the route's answer is not uses (fails when a malformed answer reads as no uses and the delete is offered)", async () => {
    const { options } = harness(SUMMER, { uses: { nope: true } });

    expect(await useDesignSystems(options).uses("summer")).toBeUndefined();
  });
});
