import { computed, type Ref } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import { type MockupPageBuild, pageBuildOf } from "../../utils/mockupBuilt";
import { useMockupBuiltSync } from "./useMockupBuiltSync";

/** Whether a build handles the page: it updates one related to a built page, and creates any other but one the mockup drew itself. It leaves out one drawn as a single sketch. */
function isHandled(page: MockupPageState): boolean {
  return !page.custom && (page.built !== undefined || !page.generated);
}

/**
 * What a build finds of each page, by the relation to the built page it
 * copies or extends, as the server reads it on the page's state, and the
 * viewer's Sync from build, which overwrites the page with its built page
 * once the developer confirmed it (see `useMockupBuiltSync`). The state
 * stream then shows the synced page, so nothing navigates. Every page is
 * without a status while `isReadOnly`: the version on screen is not the one
 * a build or a sync would read.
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

  const builds = computed(
    (): ReadonlyMap<string, MockupPageBuild> =>
      new Map(
        options.isReadOnly.value
          ? []
          : options.pages.value
              .filter(isHandled)
              .map(({ id, built }) => [id, pageBuildOf(built)] as const),
      ),
  );

  async function sync(id: string): Promise<void> {
    const page = options.pages.value.find((entry) => entry.id === id);
    const built = builds.value.get(id)?.relation;
    if (!page || !built) return;
    await syncPage(
      options.name,
      { id, title: page.title, built },
      options.viewer,
    );
  }

  return {
    /** The build status of each page a build handles, by id. */
    builds,
    /** The id of the page being synced, while one is. */
    syncing,
    sync,
    /** The build status of the open page, while it has one. */
    open: computed(() => {
      const id = options.openPage.value;
      const build = id === undefined ? undefined : builds.value.get(id);
      return build && { build, isSyncing: syncing.value === id };
    }),
    /** Syncs the open page. */
    syncOpen: async () => {
      const id = options.openPage.value;
      if (id !== undefined) await sync(id);
    },
  };
}
