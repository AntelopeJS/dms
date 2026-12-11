import { computed, ref, shallowRef } from "vue";
import {
  DESIGN_API,
  type DesignSystemInfo,
  parseCreatedSystem,
  parseSystems,
  refusalText,
} from "../../utils/designSystem";
import type { DesignSystem } from "./useDesignSystem";
import type { MockupSpecEditor } from "./useMockupSpec";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

export interface DesignSystemsOptions {
  authFetch: AuthFetch;
  /** The mockup that picks a system: it names a new system after itself, and selecting one is an edit of its spec. */
  mockup: string;
  design: DesignSystem;
  editor: Pick<MockupSpecEditor, "apply" | "file" | "saved">;
}

/**
 * The named design systems of the project, and the one this mockup uses:
 * the list, a new system made blank or as a copy of the one read, selecting
 * a system for this mockup alone, and moving the ★ platform flag, which
 * changes the dashboard for everyone. Selecting is a spec edit (`setDesign`),
 * so it is saved, undone and recorded like any other; the design is read
 * again once the spec is saved, and a system made is selected at once.
 */
export function useDesignSystems(options: DesignSystemsOptions) {
  const { t } = useI18n();
  const toast = useToast();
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
      toast.add({
        color: "error",
        title: t("dms.mockup.design_system.systems_failed"),
        description: refusalText(answer.error),
      });
      return undefined;
    }
    await load();
    return (await select(answer.data.name)) ? answer.data.name : undefined;
  }

  return {
    /** Every system of the project, `default` first, the one read with its version as the editor holds it. */
    systems,
    /** The system this mockup reads; undefined while it holds a draft, or before the first read. */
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
