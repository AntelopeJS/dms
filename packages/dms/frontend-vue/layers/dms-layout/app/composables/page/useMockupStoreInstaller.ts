import type { StoreModuleInstaller } from "#dms-ui/app/entries/composables/block-preview/storeModuleInstaller";
import {
  ConfirmActionError,
  useConfirm,
} from "#dms-ui/app/composables/confirm";
import {
  needsDependencyChoice,
  toModuleStoreEntry,
} from "../../build/utils/module-store-catalog";
import { useModuleStore } from "./useModuleStore";
import { useModuleStoreActions } from "./useModuleStoreActions";

/**
 * The mockup module store's installs, run as the Modules page runs them: the
 * same store operation, the same dialog offering a module for each interface
 * the module needs and no running module implements, and the same reload once
 * the frontend serves the new module, which redraws the frame with its
 * widgets and pages.
 */
export const useMockupStoreInstaller = (): StoreModuleInstaller => {
  const { t } = useI18n();
  const { processI18n } = useTranslation();
  const { confirm } = useConfirm();
  const errorPresenter = useApiErrorPresenter();
  const moduleStore = useModuleStore();
  const entries = computed(() =>
    (moduleStore.listing.value?.modules ?? []).map((entry) =>
      toModuleStoreEntry(entry),
    ),
  );
  const { runStoreAction } = useModuleStoreActions(moduleStore, entries);
  onMounted(() => moduleStore.start());
  onBeforeUnmount(() => moduleStore.stop());

  const installing = computed(
    () =>
      [...moduleStore.awaitingReload.value][0] ??
      entries.value.find((entry) => entry.state === "busy")?.id,
  );

  function errorOf(id: string): string | undefined {
    if (moduleStore.awaitingReload.value.has(id)) return undefined;
    return entries.value.find((entry) => entry.id === id)?.error;
  }

  async function install(id: string): Promise<void> {
    await moduleStore.load();
    const entry = entries.value.find((candidate) => candidate.id === id);
    if (entry === undefined) {
      errorPresenter.presentError(moduleStore.loadingError.value, {
        fallbackKey: "modules.store.load_error",
      });
      return;
    }
    const title = processI18n(entry.title);
    if (needsDependencyChoice(entry, "install")) {
      await runStoreAction("install", entry);
      return;
    }
    await confirm({
      title: t("modules.store.install_dialog.title", { module: title }),
      description: t("dms.mockup.store_install_body", {
        package: entry.package,
      }),
      confirmLabel: t("modules.store.actions.install"),
      confirmIcon: "i-ph-download-simple",
      icon: "i-ph-puzzle-piece",
      onConfirm: async () => {
        try {
          await moduleStore.run("install", entry);
        } catch (error) {
          throw new ConfirmActionError(
            {
              fallbackKey: "modules.store.action_failed",
              params: { module: title },
            },
            { cause: error },
          );
        }
      },
    });
  }

  return { install, installing, errorOf };
};
