import { computed, ref, type Ref } from "vue";
import { syncFromBuild } from "../../mockups/resync";

/**
 * The viewer's Sync from build: the open page of the mockup converted again
 * from the built page it links to, whether or not the built page changed. The
 * viewer's state stream then shows the refreshed page, so nothing navigates.
 * It acts only while `pageRef`, the reference of the built page the open page
 * links to, is defined, and ignores a second request while one runs. A failure
 * of the requests, such as the 409 of a block another viewer holds, is
 * presented as an API error.
 */
export function useMockupSyncFromBuild(options: {
  name: string;
  /** This browser session's viewer id: the locks it holds do not refuse its own sync. */
  viewer: string;
  pageRef: Readonly<Ref<string | undefined>>;
}) {
  const { $authFetch } = useAuthFetch();
  const { presentError } = useApiErrorPresenter();
  const isSyncing = ref(false);

  async function sync(): Promise<void> {
    const pageRef = options.pageRef.value;
    if (pageRef === undefined || isSyncing.value) return;
    isSyncing.value = true;
    try {
      await syncFromBuild(
        $authFetch,
        options.name,
        { pageRef },
        options.viewer,
      );
    } catch (error) {
      presentError(error, { fallbackKey: "dms.mockup.resync_failed" });
    } finally {
      isSyncing.value = false;
    }
  }

  return {
    /** Whether the open page links to a built page to sync from. */
    canSync: computed(() => options.pageRef.value !== undefined),
    isSyncing,
    sync,
  };
}
