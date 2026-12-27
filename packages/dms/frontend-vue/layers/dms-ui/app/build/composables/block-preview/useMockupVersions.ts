import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import type { MockupState } from "../../utils/mockup";
import { useVersionDeletion } from "./useVersionDeletion";
import {
  headKey,
  mockupHistoryEndpoint,
  parseRestore,
  parseVersion,
  parseVersionList,
  type MockupRestoreAnswer,
  type MockupVersion,
  type MockupVersionDesign,
  type MockupVersionListEntry,
} from "../../utils/mockupVersions";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

interface MockupVersionsOptions {
  name: string;
  authFetch: AuthFetch;
  /** The state the stream last sent: each one may mean a new version. */
  live: Readonly<ShallowRef<MockupState | undefined>>;
  /** Called when a restore landed, with the version it restored. */
  onRestored: (seq: number) => void;
  /** Called when a restore was refused, with the reason, or failed. */
  onRestoreFailed: (reason: { message: string } | { error: unknown }) => void;
  /** Called when a version was deleted, with its number. */
  onDeleted: (seq: number) => void;
  /** Called when a deletion failed. */
  onDeleteFailed: (reason: { error: unknown }) => void;
}

/** A mockup's version history, and the read-only preview of one of its versions. */
export interface MockupVersions {
  isOpen: Ref<boolean>;
  versions: Readonly<Ref<MockupVersionListEntry[]>>;
  isLoading: Readonly<Ref<boolean>>;
  hasFailed: Readonly<Ref<boolean>>;
  /** The version the canvas shows instead of the current spec; undefined when it shows the current one. */
  previewing: Readonly<ShallowRef<MockupVersion | undefined>>;
  /** Whether the spec changed while a version was previewed. */
  hasNewer: Readonly<Ref<boolean>>;
  isRestoring: Readonly<Ref<boolean>>;
  /** The number of the version whose restore waits for the developer's confirmation. */
  confirming: Ref<number | undefined>;
  /**
   * The design version the version to restore recorded, when it is not its
   * system's newest: the restore may take the design system back to it.
   */
  confirmingDesign: ComputedRef<MockupVersionDesign | undefined>;
  /** Whether the restore takes the design system back too, checked each time the confirmation opens; it matters only with a `confirmingDesign`. */
  restoresDesign: Ref<boolean>;
  /** How many restores took the design system back too since the history was created: the design the viewer holds is out of date each time. */
  designRestorations: Readonly<Ref<number>>;
  /** The number of the version whose deletion waits for the developer's confirmation. */
  confirmingDelete: Ref<number | undefined>;
  toggle: () => void;
  close: () => void;
  /** Shows version `seq` read-only in the canvas. */
  preview: (seq: number) => Promise<void>;
  backToCurrent: () => void;
  /** Writes the confirmed version as the current spec. */
  restore: () => Promise<void>;
  /** Deletes the confirmed version; the others keep their numbers. */
  remove: () => Promise<void>;
}

/** Asks for version `seq` to be restored, the design system taken back to the version it recorded too when `withDesign`; resolves what the restore answered. */
async function requestRestore(
  options: MockupVersionsOptions,
  seq: number,
  withDesign: boolean,
): Promise<MockupRestoreAnswer | undefined> {
  return parseRestore(
    await options.authFetch(
      mockupHistoryEndpoint(options.name, `/${seq}/restore`),
      withDesign
        ? { method: "POST", body: { design: true } }
        : { method: "POST" },
    ),
  );
}

/**
 * What a restore waits for: the version to restore, once the developer
 * confirms it, and whether it takes the design system back to the version
 * that version recorded. The choice is offered only when that design version
 * is not its system's newest, and starts checked each time it is asked for.
 */
function useRestoreConfirmation(
  versions: Readonly<Ref<readonly MockupVersionListEntry[]>>,
  previewing: Readonly<ShallowRef<MockupVersion | undefined>>,
) {
  const confirming = ref<number>();
  const restoresDesign = ref(true);
  const confirmingDesign = computed(() => {
    const seq = confirming.value;
    if (seq === undefined) return undefined;
    const design = [...versions.value, previewing.value].find(
      (version) => version?.seq === seq,
    )?.design;
    return design?.current === false ? design : undefined;
  });
  watch(
    confirming,
    (seq) => {
      if (seq !== undefined) restoresDesign.value = true;
    },
    { flush: "sync" },
  );
  return { confirming, confirmingDesign, restoresDesign };
}

/** The versions the panel lists, as the read asked for last answered them; `onRead` runs once that one ended. */
function useVersionList(options: MockupVersionsOptions, onRead: () => void) {
  const versions = ref<MockupVersionListEntry[]>([]);
  const isLoading = ref(false);
  const hasFailed = ref(false);
  let asked = 0;

  async function load(): Promise<void> {
    const ticket = ++asked;
    isLoading.value = true;
    let list: MockupVersionListEntry[] | undefined;
    try {
      const answer: unknown = await options.authFetch(
        mockupHistoryEndpoint(options.name),
      );
      list = parseVersionList(answer);
    } catch {
      list = undefined;
    }
    if (ticket !== asked) return;
    hasFailed.value = !list;
    if (list) versions.value = list;
    isLoading.value = false;
    onRead();
  }

  return { versions, isLoading, hasFailed, load };
}

/**
 * Loads the history of a mockup while its panel is open and reloads it when
 * the spec changes. A preview keeps its version until it is left: a change
 * of the spec meanwhile only sets `hasNewer`.
 */
export function useMockupVersions(
  options: MockupVersionsOptions,
): MockupVersions {
  const isOpen = ref(false);
  const { versions, isLoading, hasFailed, load } = useVersionList(
    options,
    noteNewer,
  );
  const previewing = shallowRef<MockupVersion>();
  const hasNewer = ref(false);
  const isRestoring = ref(false);
  const { confirming, confirmingDesign, restoresDesign } =
    useRestoreConfirmation(versions, previewing);
  const designRestorations = ref(0);
  let previewedHead: string | undefined;
  let requested = 0;

  function noteNewer(): void {
    if (previewing.value && headKey(versions.value) !== previewedHead) {
      hasNewer.value = true;
    }
  }

  function backToCurrent(): void {
    requested += 1;
    previewing.value = undefined;
    hasNewer.value = false;
  }

  function close(): void {
    isOpen.value = false;
    confirming.value = undefined;
    deletion.confirming.value = undefined;
    backToCurrent();
  }

  async function preview(seq: number): Promise<void> {
    const ticket = ++requested;
    try {
      const answer: unknown = await options.authFetch(
        mockupHistoryEndpoint(options.name, `/${seq}`),
      );
      const version = parseVersion(answer);
      if (!version || ticket !== requested) return;
      if (!previewing.value) {
        previewedHead = headKey(versions.value);
        hasNewer.value = false;
      }
      hasFailed.value = false;
      previewing.value = version;
    } catch {
      if (ticket === requested) hasFailed.value = true;
    }
  }

  const deletion = useVersionDeletion(options, previewing, backToCurrent, load);

  async function restore(): Promise<void> {
    const seq = confirming.value;
    const takesDesign = confirmingDesign.value && restoresDesign.value;
    confirming.value = undefined;
    if (seq === undefined || isRestoring.value) return;
    isRestoring.value = true;
    try {
      const answer = await requestRestore(options, seq, !!takesDesign);
      if (answer?.ok) {
        backToCurrent();
        options.onRestored(seq);
        if (takesDesign) designRestorations.value += 1;
        await load();
      } else {
        options.onRestoreFailed(
          answer
            ? { message: answer.message }
            : { error: new Error("The restore answered nothing readable") },
        );
      }
    } catch (error) {
      options.onRestoreFailed({ error });
    } finally {
      isRestoring.value = false;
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

  watch(options.live, () => {
    if (isOpen.value) load().catch(() => undefined);
  });

  return {
    isOpen,
    versions,
    isLoading,
    hasFailed,
    previewing,
    hasNewer,
    isRestoring,
    confirming,
    confirmingDesign,
    restoresDesign,
    designRestorations,
    confirmingDelete: deletion.confirming,
    toggle,
    close,
    preview,
    backToCurrent,
    restore,
    remove: deletion.remove,
  };
}
