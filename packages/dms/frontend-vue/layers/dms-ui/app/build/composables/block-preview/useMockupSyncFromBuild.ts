import { computed, type Ref } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupBuiltRelation } from "../../utils/mockupBuilt";
import { useMockupBuiltSync } from "./useMockupBuiltSync";

/**
 * The viewer's Sync from build: the relation of each page to the built page
 * it copies or extends, as the server reads it on the page's state, and the
 * action that overwrites the page with its built page once the developer
 * confirmed it (see `useMockupBuiltSync`). The state stream then shows the
 * synced page, so nothing navigates. No page offers it while `isReadOnly`, as
 * a sync would not rewrite the version on screen.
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
  const { syncing, sync: syncPage } = useMockupBuiltSync();

  const relations = computed(
    (): ReadonlyMap<string, MockupBuiltRelation> =>
      new Map(
        options.isReadOnly.value
          ? []
          : options.pages.value.flatMap(({ id, built }) =>
              built ? [[id, built] as const] : [],
            ),
      ),
  );

  async function sync(id: string): Promise<void> {
    const page = options.pages.value.find((entry) => entry.id === id);
    const built = relations.value.get(id);
    if (!page || !built) return;
    await syncPage(
      options.name,
      { id, title: page.title, built },
      options.viewer,
    );
  }

  return {
    /** Each page related to a built page, by id: the action and its badge show on each. */
    relations,
    /** The id of the page being synced, while one is. */
    syncing,
    sync,
    /** The relation of the open page, while it has one. */
    open: computed(() => {
      const id = options.openPage.value;
      const relation = id === undefined ? undefined : relations.value.get(id);
      return relation && { relation, isSyncing: syncing.value === id };
    }),
    /** Syncs the open page. */
    syncOpen: async () => {
      const id = options.openPage.value;
      if (id !== undefined) await sync(id);
    },
  };
}
