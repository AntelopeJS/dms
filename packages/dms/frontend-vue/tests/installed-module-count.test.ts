// @vitest-environment jsdom
import {
  computed,
  defineComponent,
  h,
  onMounted,
  ref,
  shallowRef,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  engine,
  mountInBrowser,
  stubApiData,
} from "./helpers/api-data-runtime";
import { listingEntry } from "./helpers/module-store-catalog-fixtures";
import type {
  StoreListing,
  StoreListingEntry,
} from "../layers/dms-core/app/types/module-store";
import type { ModuleCatalogEntry } from "../layers/dms-core/app/types/page";
import {
  useInstalledModuleCount,
  useInstalledModules,
} from "../layers/dms-layout/app/composables/page/useInstalledModules";
import {
  ENDPOINT_MODULES_LISTING,
  useModulesListing,
} from "../layers/dms-layout/app/composables/page/useModulesListing";
import {
  ENDPOINT_STORE_LISTING,
  useModuleStore,
} from "../layers/dms-layout/app/composables/page/useModuleStore";

type Installation = Pick<StoreListingEntry, "id"> & Partial<StoreListingEntry>;

interface FetchOptions {
  query?: { view?: string };
}

const authFetch = vi.fn();
const mounted: App[] = [];
const registered = shallowRef<ModuleCatalogEntry[]>([]);
let listing: StoreListing;

function registeredModule(id: string): ModuleCatalogEntry {
  return {
    id,
    title: id,
    description: "",
    icon: "i-ph-cube",
    hasAccess: true,
    landingSlug: `/modules/${id}/home`,
    status: "live",
    readout: [],
  };
}

function storeListing(
  modules: Installation[],
  fields: Partial<StoreListing> = {},
): StoreListing {
  return {
    enabled: true,
    busy: false,
    dev: true,
    interfaceVersion: "1.0.0",
    modules: modules.map(({ id, ...entry }) => listingEntry(id, entry)),
    ...fields,
  };
}

async function answerAsTheBackend(url: string, options?: FetchOptions) {
  if (url === ENDPOINT_MODULES_LISTING)
    return structuredClone(registered.value);
  if (options?.query?.view !== "installation") return structuredClone(listing);
  return {
    modules: listing.modules.map(({ id, state, installedVersion }) => ({
      id,
      state,
      installedVersion,
    })),
  };
}

const Badge = defineComponent({
  setup() {
    const count = useInstalledModuleCount();
    return () => h("b", String(count.value));
  },
});

let store: ReturnType<typeof useModuleStore>;
const ModulesPage = defineComponent({
  setup() {
    store = useModuleStore();
    const { modules } = useInstalledModules(useModulesListing(), store);
    onMounted(() => store.start());
    return () => h("main", String(modules.value.length));
  },
});

function mount(component: Parameters<typeof mountInBrowser>[0]): HTMLElement {
  const { app, container } = mountInBrowser(component);
  mounted.push(app);
  return container;
}

const badgeOf = (container: Element) =>
  container.querySelector("b")?.textContent;
const pageOf = (container: Element) =>
  container.querySelector("main")?.textContent;
const settle = () => new Promise((done) => setTimeout(done, 20));

beforeEach(() => {
  registered.value = [];
  listing = storeListing([]);
  Object.entries({ computed, ref, watch, onMounted }).forEach(([key, value]) =>
    vi.stubGlobal(key, value),
  );
  vi.stubGlobal("HTTP_FORBIDDEN", 403);
  vi.stubGlobal("useIsOwner", () => ref(true));
  vi.stubGlobal("useSiteLayout", () => ({
    modules: computed(() =>
      Object.fromEntries(registered.value.map((entry) => [entry.id, entry])),
    ),
  }));
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (value: string) => value,
  }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ resolveError: vi.fn() }));
  authFetch.mockImplementation(answerAsTheBackend);
  stubApiData(authFetch);
});

afterEach(() => {
  mounted.splice(0).forEach((app) => app.unmount());
  authFetch.mockClear();
  vi.unstubAllGlobals();
});

const VERSION = "1.2.0";
const RANGE = "^1.2.0";

describe("the badge and the Modules page count the same modules", () => {
  it.each<{
    name: string;
    store: Installation[];
    registered?: string[];
    fields?: Partial<StoreListing>;
    count: number;
  }>([
    {
      name: "a declared module that runs",
      store: [{ id: "lang", state: "active", installedVersion: VERSION }],
      count: 1,
    },
    {
      name: "a declared module that did not start",
      store: [{ id: "lang", state: "pending", installedVersion: RANGE }],
      count: 1,
    },
    {
      name: "a paused module",
      store: [{ id: "lang", state: "disabled", installedVersion: RANGE }],
      count: 1,
    },
    {
      name: "a declared module in error",
      store: [{ id: "lang", state: "error", installedVersion: VERSION }],
      count: 1,
    },
    {
      name: "a module whose install failed",
      store: [{ id: "lang", state: "error" }],
      count: 0,
    },
    {
      name: "an installed module with an operation running",
      store: [{ id: "lang", state: "busy", installedVersion: VERSION }],
      fields: { busy: true },
      count: 1,
    },
    {
      name: "a module being installed",
      store: [{ id: "lang", state: "busy" }],
      fields: { busy: true },
      count: 0,
    },
    {
      name: "a working copy",
      store: [
        {
          id: "lang",
          state: "active",
          installedVersion: VERSION,
          isWorkingCopy: true,
          source: "local",
        },
      ],
      count: 1,
    },
    {
      name: "a working copy whose manifest has no version",
      store: [{ id: "lang", state: "active", isWorkingCopy: true }],
      count: 1,
    },
    {
      name: "a registered module the catalog does not hold",
      store: [{ id: "lang" }],
      registered: ["orders"],
      count: 1,
    },
    {
      name: "a registered module the catalog holds too",
      store: [{ id: "lang", state: "active", installedVersion: VERSION }],
      registered: ["lang"],
      count: 1,
    },
    {
      name: "a config file that cannot be read",
      store: [{ id: "lang" }, { id: "media" }],
      registered: ["orders"],
      fields: { enabled: false, configError: "Unexpected token" },
      count: 1,
    },
  ])("$name: $count", async (state) => {
    registered.value = (state.registered ?? []).map(registeredModule);
    listing = storeListing(state.store, state.fields);

    const badge = mount(Badge);
    const page = mount(ModulesPage);
    await settle();

    expect(badgeOf(badge)).toBe(String(state.count));
    expect(pageOf(page)).toBe(String(state.count));
  });
});

describe("the badge beside the Modules page", () => {
  const LANG: Installation = {
    id: "lang",
    state: "active",
    installedVersion: VERSION,
  };
  const MEDIA: Installation = { ...LANG, id: "media" };
  const shown = ref(true);
  const Layout = defineComponent({
    setup: () => () =>
      h("div", [h(Badge), shown.value ? h(ModulesPage) : h("aside")]),
  });

  beforeEach(() => {
    shown.value = true;
    registered.value = [registeredModule("orders")];
    listing = storeListing([LANG, MEDIA, { id: "saas" }]);
  });

  it("never asks for the listing itself, before a page reads it or once that page is left, even when the page on screen refreshes its data", async () => {
    shown.value = false;
    const layout = mount(Layout);
    await settle();
    expect(badgeOf(layout)).toBe("3");

    const listingReads = () =>
      authFetch.mock.calls.filter(
        ([url, options]) =>
          url === ENDPOINT_STORE_LISTING && options?.query === undefined,
      ).length;
    expect(listingReads()).toBe(0);

    shown.value = true;
    await settle();
    shown.value = false;
    await settle();
    await engine.refreshDmsPageData();
    expect(listingReads()).toBe(1);
    expect(badgeOf(layout)).toBe("3");
  });

  it("reads the installations once, however often the page on screen refreshes its data (fails when the badge follows the page's topics, which reads them twice per load)", async () => {
    const layout = mount(Layout);
    await settle();
    await engine.refreshDmsPageData();
    await settle();

    const installationReads = authFetch.mock.calls.filter(
      ([url, options]) =>
        url === ENDPOINT_STORE_LISTING &&
        options?.query?.view === "installation",
    );
    expect(installationReads).toHaveLength(1);
    expect(badgeOf(layout)).toBe("3");
  });

  const registeredReads = () =>
    authFetch.mock.calls.filter(([url]) => url === ENDPOINT_MODULES_LISTING)
      .length;

  it("follows the registered modules of the site layout (fails when the badge reads their listing, which runs every module's status and readout hooks)", async () => {
    shown.value = false;
    const layout = mount(Layout);
    await settle();
    expect(badgeOf(layout)).toBe("3");

    registered.value = [...registered.value, registeredModule("billing")];
    await engine.refreshDmsPageData();
    await settle();

    expect(badgeOf(layout)).toBe("4");
    expect(registeredReads()).toBe(0);
  });

  it("reads the registered modules again with the Modules page on screen, and the badge agrees (fails when the page's listing opts out of the refresh)", async () => {
    const layout = mount(Layout);
    await settle();
    const readsBefore = registeredReads();

    registered.value = [...registered.value, registeredModule("billing")];
    await engine.refreshDmsPageData();
    await settle();

    expect(registeredReads()).toBe(readsBefore + 1);
    expect([badgeOf(layout), pageOf(layout)]).toEqual(["4", "4"]);
  });

  it.each<{ name: string; after: Installation[]; count: number }>([
    {
      name: "a removal",
      after: [LANG, { id: "media" }, { id: "saas" }],
      count: 2,
    },
    {
      name: "an install",
      after: [
        LANG,
        MEDIA,
        { id: "saas", state: "active", installedVersion: VERSION },
      ],
      count: 4,
    },
    {
      name: "a pause",
      after: [LANG, { ...MEDIA, state: "disabled" }, { id: "saas" }],
      count: 3,
    },
  ])("follows $name the page reads, to $count", async ({ after, count }) => {
    const layout = mount(Layout);
    await settle();
    expect([badgeOf(layout), pageOf(layout)]).toEqual(["3", "3"]);

    listing = storeListing(after);
    await store.load();
    await settle();

    expect(badgeOf(layout)).toBe(String(count));
    expect(pageOf(layout)).toBe(String(count));
  });

  it("takes an answer that arrives after the page was left", async () => {
    const layout = mount(Layout);
    await settle();

    listing = storeListing([LANG]);
    const read = store.load();
    shown.value = false;
    await read;
    await settle();

    expect(badgeOf(layout)).toBe("2");
  });
});
