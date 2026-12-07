import { useDocumentVisibility } from "@vueuse/core";
import { computed, ref, watch, type Ref } from "vue";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import { syncExtension, syncFromBuild } from "../../mockups/resync";
import type { MockupPageState } from "../../utils/mockup";

const NONE: ReadonlySet<string> = new Set();

/** The page ids of a `GET /api/mockup/:name/out-of-sync` answer, or none when it is malformed. */
function parseOutOfSync(value: Parameters<typeof isObject>[0]): Set<string> {
  if (!isObject(value) || value === null || !("pages" in value)) {
    return new Set();
  }
  const { pages } = value;
  return Array.isArray(pages) ? new Set(pages.filter(isString)) : new Set();
}

/**
 * The viewer's Sync from build: which pages of the mockup differ from the
 * built page they link to or extend, and the action that converts one of them
 * again from its built page once the developer confirmed it. An extension is
 * not converted: its blocks stay and sit on the built page as it is now. The viewer's state
 * stream then shows the refreshed page, so nothing navigates.
 *
 * The pages out of sync are read on mount, whenever a page's link moves (a
 * sync or a build records a new version) and whenever the tab shows again, as
 * the built page may have changed in another tab. None is out of sync while
 * `isReadOnly`, as a sync would not rewrite the version on screen. One sync
 * runs at a time. A failure of the sync, such as the 409 of a block another
 * viewer holds, is presented as an API error; a failed read lists none.
 */
export function useMockupSyncFromBuild(options: {
  name: string;
  /** This browser session's viewer id: the locks it holds do not refuse its own sync. */
  viewer: string;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** The page open on the canvas; undefined on the Overview. */
  openPage: Readonly<Ref<string | undefined>>;
  isReadOnly: Readonly<Ref<boolean>>;
}) {
  const { $authFetch } = useAuthFetch();
  const { presentError } = useApiErrorPresenter();
  const { confirm } = useConfirm();
  const { t } = useI18n();
  const visibility = useDocumentVisibility();
  const changed = ref<ReadonlySet<string>>(NONE);
  const syncing = ref<string>();
  let reads = 0;

  const links = computed(() =>
    options.pages.value
      .flatMap(({ id, livePage, sourceVersion }) => {
        if (livePage) return [`${id} ${livePage.ref} ${livePage.version}`];
        return sourceVersion === undefined ? [] : [`${id} ${sourceVersion}`];
      })
      .join("\n"),
  );

  async function refresh(): Promise<void> {
    const read = ++reads;
    const next = links.value
      ? await $authFetch(
          `/api/mockup/${encodeURIComponent(options.name)}/out-of-sync`,
        ).then(parseOutOfSync, () => NONE)
      : NONE;
    if (read === reads) changed.value = next;
  }

  watch(links, refresh, { immediate: true });
  watch(visibility, (state) => (state === "visible" ? refresh() : undefined));

  async function sync(id: string): Promise<void> {
    const page = options.pages.value.find((entry) => entry.id === id);
    const pageRef = page?.livePage?.ref;
    const isExtension = page?.sourceVersion !== undefined;
    if (
      !page ||
      (pageRef === undefined && !isExtension) ||
      syncing.value !== undefined
    ) {
      return;
    }
    const isConfirmed = await confirm({
      title: t("dms.mockup.resync_confirm_title", { title: page.title }),
      description: t(
        isExtension
          ? "dms.mockup.resync_extension_description"
          : "dms.mockup.resync_confirm_description",
      ),
      icon: "i-ph-arrows-clockwise",
      color: "warning",
      confirmIcon: "i-ph-arrows-clockwise",
      confirmLabel: t("dms.mockup.resync_action"),
      cancelLabel: t("dms.mockup.cancel"),
      initialFocus: "cancel",
    });
    if (!isConfirmed || syncing.value !== undefined) return;
    syncing.value = id;
    try {
      if (pageRef === undefined) {
        await syncExtension($authFetch, options.name, id);
      } else {
        await syncFromBuild(
          $authFetch,
          options.name,
          { pageRef },
          options.viewer,
        );
      }
    } catch (error) {
      presentError(error, { fallbackKey: "dms.mockup.resync_failed" });
    } finally {
      syncing.value = undefined;
    }
  }

  const outOfSync = computed(() =>
    options.isReadOnly.value ? NONE : changed.value,
  );

  return {
    /** The ids of the pages that differ from their built page. */
    outOfSync,
    /** The id of the page being synced, while one is. */
    syncing,
    sync,
    /** Set while the open page differs from its built page. */
    open: computed(() => {
      const id = options.openPage.value;
      return id !== undefined && outOfSync.value.has(id)
        ? { isSyncing: syncing.value === id }
        : undefined;
    }),
    /** Syncs the open page. */
    syncOpen: async () => {
      const id = options.openPage.value;
      if (id !== undefined) await sync(id);
    },
  };
}
