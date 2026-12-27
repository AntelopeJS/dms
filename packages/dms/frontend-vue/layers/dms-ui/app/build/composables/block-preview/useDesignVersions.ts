import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import {
  designHistoryEndpoint,
  type DesignVersion,
  type DesignVersionList,
  parseDesignRestore,
  parseDesignVersion,
  parseDesignVersionList,
  previewedDesign,
} from "../../utils/designVersions";
import { type DesignSystemInfo, refusalText } from "../../utils/designSystem";
import type { MockupVersionSummary } from "../../utils/mockupVersions";
import type { DesignSystem } from "./useDesignSystem";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

interface DesignVersionsOptions {
  authFetch: AuthFetch;
  /** The design the panel lists the versions of, which it reads again once it is restored and draws a previewed version through. */
  design: Pick<DesignSystem, "snapshot" | "showVersion" | "reloadRestored">;
  /** Called when a restore landed, with the version it restored and the one it made. */
  onRestored: (restored: number, made: number) => void;
  /** Called when a restore was refused, with the reason, or failed. */
  onRestoreFailed: (reason: { message: string } | { error: unknown }) => void;
}

/** A design system's version history, and the read-only preview of one of its versions. */
export interface DesignVersions {
  isOpen: Ref<boolean>;
  /** The design system the panel lists: the one the design read stands on; none before the first read. */
  system: ComputedRef<DesignSystemInfo | undefined>;
  versions: Readonly<Ref<MockupVersionSummary[]>>;
  isLoading: Readonly<Ref<boolean>>;
  hasFailed: Readonly<Ref<boolean>>;
  /** The version the canvas draws in place of the written design; undefined when it draws the written one. */
  previewing: Readonly<ShallowRef<DesignVersion | undefined>>;
  isRestoring: Readonly<Ref<boolean>>;
  /** The number of the version whose restore waits for the developer's confirmation. */
  confirming: Ref<number | undefined>;
  /** The number the version a restore makes gets: the newest's, plus one. */
  next: ComputedRef<number>;
  toggle: () => void;
  close: () => void;
  /** Draws version `seq` read-only in the canvas. */
  preview: (seq: number) => Promise<void>;
  backToCurrent: () => void;
  /** Makes a new version of the system with the content of version `seq`: at once, or once confirmed on the platform's system, which the real dashboard draws. */
  restore: (seq: number) => Promise<void>;
  /** Restores the version that waits for confirmation. */
  confirm: () => Promise<void>;
}

/**
 * The restore of a version of the design system the panel lists: at once, or
 * once confirmed on the platform's system, which the real dashboard draws.
 * Once it landed, the preview is left, the design is read again, what the
 * session can undo and redo is forgotten (it was made against what the
 * restore replaced) and the list is read again.
 */
function useDesignRestore(
  options: DesignVersionsOptions,
  system: Readonly<Ref<DesignSystemInfo | undefined>>,
  landed: () => Promise<void>,
) {
  const isRestoring = ref(false);
  const confirming = ref<number>();

  async function run(seq: number): Promise<void> {
    const listed = system.value;
    if (!listed || isRestoring.value) return;
    isRestoring.value = true;
    try {
      const answer = parseDesignRestore(
        await options.authFetch(
          designHistoryEndpoint(listed.name, `/${seq}/restore`),
          { method: "POST" },
        ),
      );
      if (answer?.ok) {
        await landed();
        options.onRestored(seq, answer.data.seq);
      } else {
        options.onRestoreFailed(
          answer
            ? { message: refusalText(answer.error) }
            : { error: new Error("The restore answered nothing readable") },
        );
      }
    } catch (error) {
      options.onRestoreFailed({ error });
    } finally {
      isRestoring.value = false;
    }
  }

  return {
    isRestoring,
    confirming,
    restore: async (seq: number): Promise<void> => {
      if (system.value?.platform) {
        confirming.value = seq;
        return;
      }
      await run(seq);
    },
    confirm: async (): Promise<void> => {
      const seq = confirming.value;
      confirming.value = undefined;
      if (seq !== undefined) await run(seq);
    },
  };
}

/**
 * Loads the history of the design system the design read stands on while
 * its panel is open and reads it again whenever the design read changes. A
 * version is previewed through the design's own drawing chain
 * (`showVersion`), until it is left, the panel closes or a restore lands.
 * When the design read moves to another system, the versions listed, the one
 * previewed and the one waiting for a confirmation go with the system left:
 * their numbers name other versions in the next one.
 */
export function useDesignVersions(
  options: DesignVersionsOptions,
): DesignVersions {
  const { design } = options;
  const isOpen = ref(false);
  const versions = ref<MockupVersionSummary[]>([]);
  const isLoading = ref(false);
  const hasFailed = ref(false);
  const previewing = shallowRef<DesignVersion>();
  const system = computed(() => design.snapshot.value?.system);
  const next = computed(() => (versions.value[0]?.seq ?? 0) + 1);
  let requested = 0;
  let loaded = 0;

  async function load(): Promise<void> {
    const listed = system.value;
    if (!listed) return;
    const ticket = ++loaded;
    isLoading.value = true;
    let list: DesignVersionList | undefined;
    try {
      list = parseDesignVersionList(
        await options.authFetch(designHistoryEndpoint(listed.name)),
      );
    } catch {
      list = undefined;
    }
    if (ticket !== loaded) return;
    hasFailed.value = !list;
    if (list) versions.value = list.versions;
    isLoading.value = false;
  }

  function backToCurrent(): void {
    requested += 1;
    previewing.value = undefined;
    design.showVersion(undefined);
  }

  const restoring = useDesignRestore(options, system, async () => {
    backToCurrent();
    await design.reloadRestored();
    await load();
  });

  function close(): void {
    isOpen.value = false;
    restoring.confirming.value = undefined;
    backToCurrent();
  }

  async function preview(seq: number): Promise<void> {
    const listed = system.value;
    if (!listed) return;
    const ticket = ++requested;
    try {
      const answer = parseDesignVersion(
        await options.authFetch(designHistoryEndpoint(listed.name, `/${seq}`)),
      );
      if (ticket !== requested) return;
      if (!answer?.ok) {
        hasFailed.value = true;
        return;
      }
      hasFailed.value = false;
      previewing.value = answer.data;
      design.showVersion(previewedDesign(answer.data));
    } catch {
      if (ticket === requested) hasFailed.value = true;
    }
  }

  function toggle(): void {
    if (isOpen.value) {
      close();
      return;
    }
    isOpen.value = true;
    load().catch(() => undefined);
  }

  function leaveSystem(): void {
    versions.value = [];
    restoring.confirming.value = undefined;
    backToCurrent();
  }

  watch(design.snapshot, (now, before) => {
    if (!isOpen.value) return;
    const hasMoved =
      before !== undefined && now?.system.name !== before.system.name;
    if (hasMoved) leaveSystem();
    if (hasMoved || !restoring.isRestoring.value) {
      load().catch(() => undefined);
    }
  });

  return {
    isOpen,
    system,
    versions,
    isLoading,
    hasFailed,
    previewing,
    next,
    toggle,
    close,
    preview,
    backToCurrent,
    ...restoring,
  };
}
