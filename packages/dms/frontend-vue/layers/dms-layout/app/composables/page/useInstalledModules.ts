import type { StoreListing } from "#dms-core/app/types/module-store";
import type { ModuleCatalogEntry } from "#dms-core/app/types/page";
import type { Ref } from "vue";
import {
  installedUnregistered,
  sortStoreModules,
  storeOnlyModules,
  type StoreInstallations,
  toModuleStoreEntry,
  withStoreDetails,
} from "../../build/utils/module-store-catalog";
import { ENDPOINT_STORE_LISTING } from "./useModuleStore";
import { useModulesListing } from "./useModulesListing";

type ModulesListing = ReturnType<typeof useModulesListing>;

const INSTALLATION_QUERY = { view: "installation" };

const registeredModules = (modulesListing: ModulesListing) =>
  (modulesListing.modules.value ?? []).filter((entry) => entry.hasAccess);

/**
 * The installed modules, as the Modules page lists them: the modules that
 * register pages, with the store's details, and the installed store modules
 * that register none, such as the Builder. The sidebar counts the same two
 * parts (`useInstalledModuleCount`), so the badge and the page never count
 * differently.
 *
 * @param modulesListing The registered modules
 * @param moduleStore The module store
 * @param moduleStore.listing The store's listing of modules
 */
export const useInstalledModules = (
  modulesListing: ModulesListing,
  moduleStore: { listing: Readonly<Ref<StoreListing | undefined>> },
) => {
  const { locale } = useI18n();
  const { processI18n } = useTranslation();

  const storeModules = computed(() =>
    sortStoreModules(
      (moduleStore.listing.value?.modules ?? []).map((entry) =>
        toModuleStoreEntry(entry, modulesListing.modules.value ?? []),
      ),
      processI18n,
      locale.value,
    ),
  );

  const modules = computed<ModuleCatalogEntry[]>(() => {
    const registered = withStoreDetails(
      registeredModules(modulesListing),
      storeModules.value,
    );
    return [...registered, ...storeOnlyModules(storeModules.value, registered)];
  });

  return { storeModules, modules };
};

/**
 * How many modules are installed, for the sidebar's badge. It reads the store
 * listing's `installation` view, which never waits for npm. The listing itself
 * it never asks for, but follows: once a page that shows the listing reads it
 * (the Modules page, after an install, a removal or a pause), the count is
 * taken from that answer.
 *
 * The browser makes the read, and the count shows once mounted and the read is
 * over, whether it answered or failed. Until then the badge is absent: on the
 * server and on the browser's first render, which would otherwise mismatch,
 * and while the read runs, so the count never shows without the store's
 * modules.
 */
export const useInstalledModuleCount = () => {
  const isOwner = useIsOwner();
  const endpoint = () => (isOwner.value ? ENDPOINT_STORE_LISTING : null);
  const modulesListing = useModulesListing();
  const installations = useApiData<StoreInstallations>(endpoint, {
    server: false,
    query: INSTALLATION_QUERY,
  });
  const pageListing = useApiData<StoreListing>(endpoint, {
    server: false,
    immediate: false,
    refreshOnPageRefresh: false,
  });
  watch(pageListing.data, (listing) => {
    if (listing) installations.data.value = listing;
  });
  const isMounted = ref(false);
  onMounted(() => (isMounted.value = true));
  const isSettled = computed(
    () =>
      installations.status.value === "success" ||
      installations.status.value === "error",
  );
  return computed(() => {
    if (!isMounted.value || !isSettled.value) return 0;
    const registered = registeredModules(modulesListing);
    const store = installations.data.value?.modules ?? [];
    return registered.length + installedUnregistered(store, registered).length;
  });
};
