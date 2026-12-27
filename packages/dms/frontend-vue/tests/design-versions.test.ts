// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick } from "vue";
import { useDesignSystem } from "../layers/dms-ui/app/entries/composables/block-preview/useDesignSystem";
import { useDesignVersions } from "../layers/dms-ui/app/entries/composables/block-preview/useDesignVersions";
import { brandName } from "../layers/dms-ui/app/entries/utils/designSystemView";
import { fakeDesign } from "./helpers/mockup-design-backend";
import { compiledComponents } from "./helpers/mockup-design-values";
import {
  fakeDesignHistory,
  V1_LOGO,
  WRITTEN_VARIABLES,
} from "./helpers/mockup-design-versions";

const READ = "GET /api/mockup-design?mockup=demo";
const LIST = "GET /api/mockup-design/systems/omnitec/history";
const PRIMARY = "--ui-color-primary-500";
const V1_PRIMARY = "#4dd9e6";
const V3_PRIMARY = "#00bc7d";

type Init = { method?: string; body?: unknown };

/** The design system editor and the history panel over the fake routes, every request recorded and the toasts and refusals the panel raised. */
function editor(platform = false) {
  const design = fakeDesign();
  const history = fakeDesignHistory(design, "omnitec", platform);
  const requests: string[] = [];
  const held = new Map<string, Promise<void>>();
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (url: string, init?: Init) => {
      requests.push(`${init?.method ?? "GET"} ${url}`);
      await held.get(url);
      const answered = history.answer(url, init);
      return answered ?? structuredClone(design.answer(url, init));
    },
  }));
  const restored: [number, number][] = [];
  const refused: unknown[] = [];
  const scope = effectScope();
  const made = scope.run(() => {
    const system = useDesignSystem({
      authFetch: useAuthFetch().$authFetch,
      logoUrl: () => undefined,
      mockup: "demo",
      base: "/",
    });
    const versions = useDesignVersions({
      authFetch: useAuthFetch().$authFetch,
      design: system,
      onRestored: (from, to) => restored.push([from, to]),
      onRestoreFailed: (reason) => refused.push(reason),
    });
    return { system, versions };
  });
  if (!made) throw new Error("the editor did not start");
  return { ...made, design, history, requests, held, restored, refused, scope };
}

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) {
    await nextTick();
    await Promise.resolve();
  }
}

async function opened(platform = false) {
  const open = editor(platform);
  await open.system.load();
  await settle();
  open.versions.toggle();
  await settle();
  return open;
}

const count = (requests: readonly string[], request: string) =>
  requests.filter((one) => one === request).length;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the history of a design system: the list", () => {
  it("keeps the phrases a version was recorded with, and none for one without (fails when the list drops the phrases the panel words)", async () => {
    const { system, versions, history } = editor();
    await system.load();
    history.record(
      "you",
      "Design system mode: Set the corner radius to 12 px",
      [{ kind: "radius", values: { from: 8, to: 12 } }],
    );
    await system.load();
    versions.toggle();
    await settle();

    expect(versions.versions.value.map(({ phrases }) => phrases)).toEqual([
      [{ kind: "radius", values: { from: 8, to: 12 } }],
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("reads the list when the panel opens and not before (fails when the history is read at once, or never)", async () => {
    const { system, versions, requests } = editor();
    await system.load();
    await settle();
    expect(count(requests, LIST)).toBe(0);

    versions.toggle();
    await settle();

    expect(count(requests, LIST)).toBe(1);
    expect(versions.versions.value.map(({ seq }) => seq)).toEqual([3, 2, 1]);
  });

  it("reads the list again when the design read changes while it is open, and only then (fails when a new version stays out of the list, or a closed panel reads on every design read)", async () => {
    const { system, versions, history, requests } = editor();
    await system.load();
    history.record("ai", "A change from the AI");
    await system.load();
    await settle();
    expect(count(requests, LIST)).toBe(0);

    versions.toggle();
    await settle();
    history.record("you", "Another change");
    await system.load();
    await settle();

    expect(count(requests, LIST)).toBe(2);
    expect(versions.versions.value.map(({ seq }) => seq)).toEqual([
      5, 4, 3, 2, 1,
    ]);
  });
});

describe("the history of a design system: Aperçu", () => {
  it("draws the version through the design's own chain, its values, rules, brand and logos, and gives the written design back on leaving (fails when a surface keeps the written design, or the preview is never dropped)", async () => {
    const { system, versions } = await opened();
    expect(system.shown.value?.light[PRIMARY]).toBe(V3_PRIMARY);
    expect(system.previewVariables.value).toEqual(WRITTEN_VARIABLES);

    await versions.preview(1);

    expect(system.shown.value?.light[PRIMARY]).toBe(V1_PRIMARY);
    expect(system.shown.value?.increasedContrast.light[PRIMARY]).toBe(
      V1_PRIMARY,
    );
    expect(system.shownCss.value).toContain("border-radius: var(--radius-sm);");
    expect(brandName(system.shownDocument.value)).toBe("Omnitec");
    expect(system.shownColors.value.primary).toBe("dms");
    expect(system.logoUrl("default", "light")).toBe(V1_LOGO);
    expect(system.previewVariables.value.light?.[PRIMARY]).toBe(V1_PRIMARY);
    expect(system.previewVariables.value.atoms).toEqual(
      compiledComponents({ button: { "*": { radius: "sm" } } }),
    );
    expect(system.previewVariables.value.assets?.logo?.default).toEqual({
      light: V1_LOGO,
      dark: V1_LOGO,
    });

    versions.backToCurrent();

    expect(system.shown.value?.light[PRIMARY]).toBe(V3_PRIMARY);
    expect(system.shownCss.value).toContain("border-radius: var(--radius-lg);");
    expect(brandName(system.shownDocument.value)).toBe("Omnitec Labs");
    expect(system.logoUrl("default", "light")).toBe(
      "/@dms-design/systems/omnitec/brand/logo-v3.svg",
    );
    expect(system.previewVariables.value).toEqual(WRITTEN_VARIABLES);
  });

  it("locks the design: not editable, nothing to undo or redo, and every write refused (fails when a write, an undo or a redo lands under a version that is only being looked at)", async () => {
    const { system, versions, requests } = await opened();
    await system.apply({ kind: "vision", text: "Bold" });
    await settle();
    expect(system.isEditable.value).toBe(true);
    expect(system.canUndo.value).toBe(true);
    const patches = () =>
      requests.filter((request) => request.startsWith("PATCH")).length;
    const written = patches();

    await versions.preview(1);
    await system.undo();
    await system.redo();
    await system.apply({ kind: "vision", text: "Louder" });
    await settle();

    expect(system.isEditable.value).toBe(false);
    expect(system.canUndo.value).toBe(false);
    expect(system.canRedo.value).toBe(false);
    expect(patches()).toBe(written);

    versions.backToCurrent();

    expect(system.isEditable.value).toBe(true);
    expect(system.canUndo.value).toBe(true);
  });

  it("no longer says it failed once a version is drawn (fails when the failure of one preview stays over the next)", async () => {
    const { versions, held } = await opened();
    held.set(
      `${LIST.slice("GET ".length)}/1`,
      Promise.reject(new Error("offline")),
    );
    await versions.preview(1);
    expect(versions.hasFailed.value).toBe(true);

    held.clear();
    await versions.preview(1);

    expect(versions.previewing.value?.seq).toBe(1);
    expect(versions.hasFailed.value).toBe(false);
  });

  it("drops the preview when the panel closes (fails when closing the panel leaves the old version drawn)", async () => {
    const { system, versions } = await opened();
    await versions.preview(2);
    expect(system.isPreviewing.value).toBe(true);

    versions.close();

    expect(system.isPreviewing.value).toBe(false);
    expect(versions.previewing.value).toBeUndefined();
    expect(system.shown.value?.light[PRIMARY]).toBe(V3_PRIMARY);
  });

  it("keeps the version asked for last when answers arrive out of order (fails when a slow answer for an earlier version replaces the later one)", async () => {
    const { system, versions, held } = await opened();
    let release = (): void => undefined;
    held.set(
      "/api/mockup-design/systems/omnitec/history/1",
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const slow = versions.preview(1);
    await versions.preview(2);
    release();
    await slow;
    await settle();

    expect(versions.previewing.value?.seq).toBe(2);
    expect(system.shown.value?.light[PRIMARY]).toBe("#8e51ff");
  });
});

describe("the history of a design system: Restaurer", () => {
  const restores = (requests: readonly string[]) =>
    requests.filter((request) => request.endsWith("/restore"));

  it("restores at once on a system that is not the platform's (fails when it asks first for a system that only adds a version)", async () => {
    const { versions, requests } = await opened(false);

    await versions.restore(1);

    expect(versions.confirming.value).toBeUndefined();
    expect(restores(requests)).toEqual([
      "POST /api/mockup-design/systems/omnitec/history/1/restore",
    ]);
  });

  it("waits for the confirmation on the platform's system, and restores once confirmed (fails when the real dashboard changes with no question, or the confirmation restores nothing)", async () => {
    const { versions, requests } = await opened(true);

    await versions.restore(2);

    expect(versions.confirming.value).toBe(2);
    expect(versions.next.value).toBe(4);
    expect(restores(requests)).toEqual([]);

    await versions.confirm();

    expect(versions.confirming.value).toBeUndefined();
    expect(restores(requests)).toEqual([
      "POST /api/mockup-design/systems/omnitec/history/2/restore",
    ]);
  });

  it("leaves the preview, reads the design again, forgets the session's undo and redo, reads the list again and says so (fails when any one of the five is left out, or the list is read twice)", async () => {
    const { system, versions, requests, restored } = await opened();
    await system.apply({ kind: "vision", text: "Bold" });
    await settle();
    expect(system.canUndo.value).toBe(true);
    await versions.preview(1);
    const reads = count(requests, READ);
    const lists = count(requests, LIST);

    await versions.restore(1);
    await settle();

    expect(versions.previewing.value).toBeUndefined();
    expect(system.isEditable.value).toBe(true);
    expect(count(requests, READ)).toBe(reads + 1);
    expect(system.canUndo.value).toBe(false);
    expect(count(requests, LIST)).toBe(lists + 1);
    expect(versions.versions.value[0]?.seq).toBe(4);
    expect(system.shown.value?.light[PRIMARY]).toBe(V1_PRIMARY);
    expect(restored).toEqual([[1, 4]]);
  });

  it("keeps the preview and says why when the builder refuses the restore (fails when a refused restore leaves the preview or reports nothing)", async () => {
    const { versions, history, refused, system } = await opened();
    history.refusal = "the version no longer compiles";
    await versions.preview(1);

    await versions.restore(1);

    expect(refused).toEqual([{ message: "the version no longer compiles" }]);
    expect(versions.previewing.value?.seq).toBe(1);
    expect(system.isPreviewing.value).toBe(true);
    expect(versions.isRestoring.value).toBe(false);
  });
});

describe("the history of a design system: a move to another system", () => {
  const LIST_OF_SUMMER = "/api/mockup-design/systems/summer/history";

  function moveToSummer({ design, history }: ReturnType<typeof editor>) {
    const summer = fakeDesignHistory(design, "summer", false);
    vi.spyOn(history, "answer").mockImplementation(summer.answer);
  }

  it("leaves the version previewed and the restore waiting for a confirmation (fails when either stays and restores its number into the system moved to)", async () => {
    const open = await opened(true);
    const { system, versions, requests } = open;
    await versions.preview(1);
    await versions.restore(1);
    expect(versions.confirming.value).toBe(1);

    moveToSummer(open);
    await system.load();
    await settle();
    await versions.confirm();

    expect(versions.system.value?.name).toBe("summer");
    expect(versions.previewing.value).toBeUndefined();
    expect(system.isPreviewing.value).toBe(false);
    expect(requests.filter((one) => one.startsWith("POST"))).toEqual([]);
  });

  it("lists no version until the list of the system moved to is read (fails when the versions of the system left can still be restored meanwhile)", async () => {
    const open = await opened();
    const { system, versions, held } = open;
    let release = (): void => undefined;
    held.set(
      LIST_OF_SUMMER,
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    moveToSummer(open);
    await system.load();
    await settle();
    expect(versions.versions.value).toEqual([]);

    release();
    await settle();
    expect(versions.versions.value.map(({ seq }) => seq)).toEqual([3, 2, 1]);
  });
});
