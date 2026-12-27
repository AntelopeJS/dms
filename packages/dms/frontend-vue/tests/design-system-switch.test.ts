// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import { useDesignSystem } from "../layers/dms-ui/app/entries/composables/block-preview/useDesignSystem";
import { designSystemChanged } from "../layers/dms-ui/app/entries/utils/designRevision";
import { fakeDesign } from "./helpers/mockup-design-backend";
import type { FakeSystem } from "./helpers/mockup-design-systems";

const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };
const READ = "GET /api/mockup-design?mockup=demo";

type Init = { method?: string; body?: unknown };

/** The design system editor of mockup demo over the fake routes, whose spec names the system `named` says; the requests it sends are recorded. */
function editor() {
  const design = fakeDesign();
  design.systems = [DEFAULT, SUMMER];
  const named = ref<string>();
  const requests: string[] = [];
  const held = new Map<string, Promise<void>>();
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (url: string, init?: Init) => {
      const request = `${init?.method ?? "GET"} ${url}`;
      requests.push(request);
      design.mockupDesign = named.value;
      const answered = structuredClone(design.answer(url, init));
      await held.get(request);
      return answered;
    },
  }));
  const scope = effectScope();
  const system = scope.run(() =>
    useDesignSystem({
      authFetch: useAuthFetch().$authFetch,
      logoUrl: () => undefined,
      mockup: "demo",
      base: "/",
      specDesign: () => named.value,
    }),
  );
  if (!system) throw new Error("the editor did not start");
  return { system, design, named, requests, held, scope };
}

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) {
    await nextTick();
    await Promise.resolve();
  }
}

const reads = (requests: readonly string[]) =>
  requests.filter((request) => request === READ).length;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the editor reads the design again", () => {
  it("when the development server reports a change of the system it reads, and of no other (fails when it reads on any system's change, or on none)", async () => {
    const { system, requests, scope } = editor();
    await system.load();
    await settle();
    const before = reads(requests);

    designSystemChanged("summer");
    await settle();
    expect(reads(requests)).toBe(before);

    designSystemChanged("default");
    await settle();
    expect(reads(requests)).toBe(before + 1);
    scope.stop();
  });

  it("when the mockup's spec names another system, and then stands on it (fails when it keeps the system it read)", async () => {
    const { system, named, scope } = editor();
    await system.load();
    expect(system.snapshot.value?.system?.name).toBe("default");

    named.value = "summer";
    await settle();

    expect(system.snapshot.value?.system).toEqual({
      name: "summer",
      platform: false,
      seq: 1,
    });
    scope.stop();
  });

  it("not for a spec that already names the system it reads (fails when each spec change is a read)", async () => {
    const { system, named, requests, scope } = editor();
    named.value = "summer";
    await system.load();
    await settle();
    const before = reads(requests);

    named.value = "summer";
    await settle();

    expect(reads(requests)).toBe(before);
    scope.stop();
  });

  it("and keeps the answer of the latest read when two overlap, the earlier one answering last (fails when a slow read of the system left behind replaces the one picked)", async () => {
    const { system, named, held, scope } = editor();
    let release = () => {};
    held.set(
      READ,
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const slow = system.load();
    await settle();
    held.delete(READ);

    named.value = "summer";
    await settle();
    expect(system.snapshot.value?.system?.name).toBe("summer");
    release();
    await slow;
    await settle();

    expect(system.snapshot.value?.system?.name).toBe("summer");
    scope.stop();
  });
});

describe("a design that could not be read or written", () => {
  const refusal = (detail: string) => ({
    ok: false,
    error: { code: "invalid_config", detail },
  });

  it("is no longer reported once it is read again (fails when one failed read stays on screen after the file is repaired)", async () => {
    const { system, design, scope } = editor();
    await system.load();
    vi.spyOn(design, "answer").mockReturnValueOnce(refusal("theme.json"));
    designSystemChanged("default");
    await settle();
    expect(system.status.value).toBe("failed");

    designSystemChanged("default");
    await settle();

    expect(system.status.value).toBe("ready");
    expect(system.problem.value).toBeUndefined();
    scope.stop();
  });

  it("keeps why a change was refused over a later read (fails when any good read clears the failure)", async () => {
    const { system, design, scope } = editor();
    await system.load();
    vi.spyOn(design, "answer").mockReturnValueOnce(refusal("roles/primary"));
    await system.apply({ kind: "role", role: "primary", palette: "violet" });
    const { value: refused } = system.problem;
    expect(refused).toContain("roles/primary");

    designSystemChanged("default");
    await settle();

    expect(system.status.value).toBe("failed");
    expect(system.problem.value).toBe(refused);
    scope.stop();
  });
});

describe("the editor's history across a switch of system", () => {
  const change = { kind: "role", role: "primary", palette: "violet" } as const;

  it("drops its undo and redo when the system it reads changes, so an undo never lands on another system (fails when the entry outlives the switch)", async () => {
    const { system, named, scope } = editor();
    await system.load();
    await system.apply(change);
    await settle();
    expect(system.canUndo.value).toBe(true);

    named.value = "summer";
    await settle();

    expect(system.canUndo.value).toBe(false);
    expect(system.canRedo.value).toBe(false);
    scope.stop();
  });

  it("keeps its undo over reads of the same system (fails when each read empties the history)", async () => {
    const { system, scope } = editor();
    await system.load();
    await system.apply(change);
    await settle();

    await system.load();
    designSystemChanged("default");
    await settle();

    expect(system.canUndo.value).toBe(true);
    scope.stop();
  });

  it("records no entry for a write that finished after the system read changed (fails when an undo then writes to the system switched to)", async () => {
    const { system, named, held, design, scope } = editor();
    await system.load();
    let release = () => {};
    held.set(
      "PATCH /api/mockup-design?mockup=demo",
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );

    const writing = system.apply(change);
    await settle();
    named.value = "summer";
    await settle();
    release();
    await writing;
    await settle();

    expect(system.canUndo.value).toBe(false);
    expect(design.writes).toHaveLength(1);
    scope.stop();
  });

  it("is ready for the next change once a write landed after the system read changed (fails when the status stays on writing, which locks the settings of the system switched to)", async () => {
    const { system, named, held, scope } = editor();
    await system.load();
    let release = () => {};
    held.set(
      "PATCH /api/mockup-design?mockup=demo",
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );

    const writing = system.apply(change);
    await settle();
    expect(system.status.value).toBe("writing");
    named.value = "summer";
    await settle();
    release();
    await writing;

    expect(system.snapshot.value?.system.name).toBe("summer");
    expect(system.status.value).toBe("ready");
    scope.stop();
  });

  it("no longer says it writes once the design read back is not editable (fails when the status stays on writing in place of why the design is locked)", async () => {
    const { system, design, scope } = editor();
    await system.load();
    design.locked = "uses a reference";

    await system.apply(change);

    expect(system.isEditable.value).toBe(false);
    expect(system.status.value).toBe("ready");
    scope.stop();
  });

  it("sends every write naming the mockup, so the server writes its system (fails when a write is sent unnamed)", async () => {
    const { system, requests, scope } = editor();
    await system.load();

    await system.apply(change);
    await settle();

    expect(requests.filter((request) => request.startsWith("PATCH"))).toEqual([
      "PATCH /api/mockup-design?mockup=demo",
    ]);
    scope.stop();
  });
});
