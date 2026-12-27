import { h, ref } from "vue";
import { ConfirmActionError } from "../../../composables/confirm/types";
import MockupSyncLostBlocks from "../../components/block-preview/MockupSyncLostBlocks.vue";
import { syncFromBuild } from "../../mockups/resync";
import {
  type MockupBuiltRelation,
  syncBlockedKey,
} from "../../utils/mockupBuilt";
import { displayTitle } from "../../utils/mockupTitles";

/** A page Sync from build overwrites: its id, its title, and how it stands against its built page. */
export interface MockupSyncPage {
  id: string;
  title: string;
  built: MockupBuiltRelation;
}

/**
 * Sync from build, the same wherever it is offered: in the viewer's Overview
 * and canvas, and on a card of the Mockups page. A confirmation lists the
 * blocks of the mockup page the sync loses, then the page is overwritten
 * with its built page: nothing is merged. A refusal, such as a block another
 * viewer holds, shows in the dialog, which stays open. One sync runs at a
 * time: `syncing` holds the id of its page meanwhile. `sync` answers the
 * URL of the synced page, or undefined when it did not run: the page cannot
 * be synced, another sync runs, or the user cancelled.
 */
export function useMockupBuiltSync() {
  const { $authFetch } = useAuthFetch();
  const { confirm } = useConfirm();
  const { t } = useI18n();
  const { processI18n } = useTranslation();
  const syncing = ref<string>();

  async function sync(
    mockup: string,
    page: MockupSyncPage,
    viewer?: string,
  ): Promise<string | undefined> {
    if (syncing.value !== undefined || syncBlockedKey(page.built)) {
      return undefined;
    }
    syncing.value = page.id;
    let url: string | undefined;
    try {
      const isSynced = await confirm({
        title: t("dms.mockup.resync_confirm_title", {
          title: displayTitle(page.title, (text) => processI18n(text)),
        }),
        description: t("dms.mockup.resync_confirm_description"),
        body: () => h(MockupSyncLostBlocks, { blocks: page.built.localBlocks }),
        icon: "i-ph-arrows-clockwise",
        color: "warning",
        confirmIcon: "i-ph-arrows-clockwise",
        confirmLabel: t("dms.mockup.resync_action"),
        cancelLabel: t("dms.mockup.cancel"),
        initialFocus: "cancel",
        onConfirm: async () => {
          try {
            url = await syncFromBuild($authFetch, mockup, page.id, viewer);
          } catch (error) {
            throw new ConfirmActionError(
              { fallbackKey: "dms.mockup.resync_failed" },
              { cause: error },
            );
          }
        },
      });
      return isSynced ? url : undefined;
    } finally {
      syncing.value = undefined;
    }
  }

  return { syncing, sync };
}
