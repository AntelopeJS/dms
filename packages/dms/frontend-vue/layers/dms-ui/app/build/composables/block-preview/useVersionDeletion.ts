import { ref, type Ref, type ShallowRef } from "vue";
import {
  mockupHistoryEndpoint,
  parseDeletion,
  type MockupVersion,
} from "../../utils/mockupVersions";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

interface VersionDeletionOptions {
  name: string;
  authFetch: AuthFetch;
  /** Called when a version was deleted, with its number. */
  onDeleted: (seq: number) => void;
  /** Called when a deletion failed. */
  onDeleteFailed: (reason: { error: unknown }) => void;
}

/** Asks for version `seq` to be deleted; resolves whether it is gone. */
async function requestDeletion(
  options: VersionDeletionOptions,
  seq: number,
): Promise<boolean> {
  const deleted = parseDeletion(
    await options.authFetch(mockupHistoryEndpoint(options.name, `/${seq}`), {
      method: "DELETE",
    }),
  );
  if (deleted === undefined) {
    throw new Error("The deletion answered nothing readable");
  }
  return deleted;
}

/** What a deletion of a version offers: the version waiting for confirmation, and the deletion. */
export interface VersionDeletion {
  /** The number of the version whose deletion waits for the developer's confirmation. */
  confirming: Ref<number | undefined>;
  remove: () => Promise<void>;
}

/**
 * The deletion of one version of a mockup's history, after the developer
 * confirmed it: the version is gone, the others keep their numbers, a
 * preview of the deleted version is left, and the list is read again.
 */
export function useVersionDeletion(
  options: VersionDeletionOptions,
  previewing: Readonly<ShallowRef<MockupVersion | undefined>>,
  backToCurrent: () => void,
  reload: () => Promise<void>,
): VersionDeletion {
  const confirming = ref<number>();

  async function remove(): Promise<void> {
    const seq = confirming.value;
    confirming.value = undefined;
    if (seq === undefined) return;
    try {
      if (await requestDeletion(options, seq)) {
        if (previewing.value?.seq === seq) backToCurrent();
        options.onDeleted(seq);
      }
    } catch (error) {
      options.onDeleteFailed({ error });
    }
    await reload();
  }

  return { confirming, remove };
}
