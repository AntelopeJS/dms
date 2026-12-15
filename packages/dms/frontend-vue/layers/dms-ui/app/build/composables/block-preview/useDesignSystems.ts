import { computed, ref, shallowRef } from "vue";
import {
  DESIGN_API,
  type DesignSystemInfo,
  type DesignSystemUses,
  type SystemDeletion,
  parseCreatedSystem,
  parseSystemDeletion,
  parseSystems,
  parseSystemUses,
} from "../../utils/designSystem";
import type { DesignSystem } from "./useDesignSystem";
import type { MockupSpecEditor } from "./useMockupSpec";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/** How deleting a system ended: it is gone, a mockup still names it, or it stayed (refused or failed, which the presenter has told). */
export type SystemRemoval =
  | { kind: "deleted" }
  | { kind: "blocked"; mockups: readonly string[] }
  | { kind: "kept" };

export interface DesignSystemsOptions {
  authFetch: AuthFetch;
  /** The mockup that picks a system: it names a new system after itself, and selecting one is an edit of its spec. */
  mockup: string;
  design: Pick<DesignSystem, "snapshot" | "load">;
  editor: Pick<MockupSpecEditor, "apply" | "file" | "saved">;
}

/** What a deletion of a system loses, as `GET /systems/:name/uses` answers it. */
async function readUses(
  authFetch: AuthFetch,
  name: string,
): Promise<DesignSystemUses | undefined> {
  return parseSystemUses(
    await authFetch(`${DESIGN_API}/systems/${encodeURIComponent(name)}/uses`),
  );
}

/** `uses` without `mockup`, which a deletion does not wait on: it moves off the system first. */
function usesOf(
  uses: DesignSystemUses | undefined,
  mockup: string,
): DesignSystemUses | undefined {
  return (
    uses && {
      ...uses,
      mockups: uses.mockups.filter((each) => each !== mockup),
    }
  );
}

async function sendDeletion(
  authFetch: AuthFetch,
  name: string,
): Promise<SystemDeletion | undefined> {
  return parseSystemDeletion(
    await authFetch(`${DESIGN_API}/systems/${encodeURIComponent(name)}`, {
      method: "DELETE",
    }),
  );
}

/**
 * The named design systems of the project, and the one this mockup uses:
 * the list, a new system made blank or as a copy of the one read, selecting
 * a system for this mockup alone, and moving the ★ platform flag, which
 * changes the dashboard for everyone. Selecting is a spec edit (`setDesign`),
 * so it is saved, undone and recorded like any other; the design is read
 * again once the spec is saved, and a system made is selected at once.
 * Deleting a system first moves this mockup to the ★ platform system when it
 * reads the one deleted.
 */
export function useDesignSystems(options: DesignSystemsOptions) {
  const presenter = useApiErrorPresenter();
  const { design, editor } = options;
  const listed = shallowRef<readonly DesignSystemInfo[]>([]);
  const isBusy = ref(false);

  const current = computed(() => design.snapshot.value?.system);
  const systems = computed((): readonly DesignSystemInfo[] => {
    const reading = current.value;
    if (!reading) return listed.value;
    const own = listed.value;
    return own.some(({ name }) => name === reading.name)
      ? own.map((system) => (system.name === reading.name ? reading : system))
      : [...own, reading];
  });

  async function attempt<T>(run: () => Promise<T>): Promise<T | undefined> {
    try {
      return await run();
    } catch (error) {
      presenter.presentError(error, {
        fallbackKey: "dms.mockup.design_system.systems_failed",
      });
      return undefined;
    }
  }

  async function busy<T>(run: () => Promise<T>): Promise<T> {
    isBusy.value = true;
    try {
      return await run();
    } finally {
      isBusy.value = false;
    }
  }

  async function load(): Promise<void> {
    const list = parseSystems(
      await attempt(() => options.authFetch(`${DESIGN_API}/systems`)),
    );
    if (list) listed.value = list;
  }

  async function select(name: string): Promise<boolean> {
    if (name === current.value?.name) return true;
    editor.apply({ kind: "setDesign", design: name });
    await editor.saved();
    if (editor.file.value?.design !== name) return false;
    return design.load();
  }

  async function make(body: {
    name: string;
    from?: string;
  }): Promise<string | undefined> {
    const answer = parseCreatedSystem(
      await attempt(() =>
        options.authFetch(`${DESIGN_API}/systems`, { method: "POST", body }),
      ),
    );
    if (!answer) return undefined;
    if (!answer.ok) {
      presenter.presentError(answer.error, {
        fallbackKey: "dms.mockup.design_system.systems_failed",
      });
      return undefined;
    }
    await load();
    return (await select(answer.data.name)) ? answer.data.name : undefined;
  }

  async function remove(name: string): Promise<SystemRemoval> {
    const platform = systems.value.find((system) => system.platform);
    if (name === current.value?.name) {
      if (!platform || !(await select(platform.name))) return { kind: "kept" };
    }
    const answer = await attempt(() => sendDeletion(options.authFetch, name));
    if (!answer) return { kind: "kept" };
    if (answer.kind === "blocked") return answer;
    if (answer.kind === "refused") {
      presenter.presentError(answer.error, {
        fallbackKey: "dms.mockup.design_system.systems_failed",
      });
      return { kind: "kept" };
    }
    listed.value = answer.systems;
    return { kind: "deleted" };
  }

  return {
    /** Every system of the project, `default` first, the one read with its version as the editor holds it. */
    systems,
    /** The system this mockup reads; undefined before the first read. */
    current,
    /** Whether a system is being made, selected or moved to the ★. */
    isBusy,
    /** Whether the mockup's spec is read, which selecting a system edits. */
    canSelect: computed(() => editor.file.value !== undefined),
    load,
    /** Has this mockup use the system `name`: true once its spec is saved and the design read from it. */
    select: (name: string) => busy(() => select(name)),
    /** Makes a blank system named after this mockup and selects it; its name, or undefined when it was refused. */
    create: () => busy(() => make({ name: options.mockup })),
    /** Copies the system this mockup reads under its own name and selects the copy; its name, or undefined. */
    duplicate: () => {
      const from = current.value?.name;
      return from === undefined
        ? Promise.resolve(undefined)
        : busy(() => make({ name: from, from }));
    },
    /** What a deletion of `name` loses: its versions, and the mockups other than this one whose spec names it; undefined when it could not be read. */
    uses: (name: string) =>
      busy(async () =>
        usesOf(
          await attempt(() => readUses(options.authFetch, name)),
          options.mockup,
        ),
      ),
    /** Deletes `name`, after moving this mockup to the ★ platform system when it reads `name`; the refusal when a mockup still names it. */
    remove: (name: string) => busy(() => remove(name)),
    /** Makes `name` the ★ platform system the dashboard draws, for every user; false when the server refuses. */
    setPlatform: (name: string) =>
      busy(async () => {
        const moved = parseSystems(
          await attempt(() =>
            options.authFetch(`${DESIGN_API}/platform`, {
              method: "PUT",
              body: { system: name },
            }),
          ),
        );
        if (!moved) return false;
        await design.load();
        listed.value = moved;
        return true;
      }),
  };
}

export type DesignSystems = ReturnType<typeof useDesignSystems>;
