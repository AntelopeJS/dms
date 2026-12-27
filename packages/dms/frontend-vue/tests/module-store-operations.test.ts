// @vitest-environment jsdom
/**
 * The module store's operations as the Modules page runs them, over the
 * runtime's real async data and catalogs: the follow-up of a running operation
 * and what the owner is told of a refused one.
 *
 * @packageDocumentation
 */
import {
  computed,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import {
  mountInBrowser,
  stubApiData,
  type ApiAnswer,
} from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";
import { listingEntry } from "./helpers/module-store-catalog-fixtures";
import core from "../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import layout from "../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";
import { useApiErrorPresenter } from "../layers/dms-core/app/composables/useApiErrorPresenter";
import { useModuleStoreActions } from "../layers/dms-layout/app/composables/page/useModuleStoreActions";
import { toModuleStoreEntry } from "../layers/dms-layout/app/entries/utils/module-store-catalog";
import { useModuleStore } from "../layers/dms-layout/app/composables/page/useModuleStore";

type MediaState = Parameters<typeof listingEntry>[1];

const listingOf = (media: MediaState) => ({
  enabled: true,
  busy: media?.state === "busy",
  dev: true,
  interfaceVersion: "1.0.0",
  modules: [
    {
      ...listingEntry("media", media),
      missingInterfaces: [],
      operation: undefined,
      frontendRequirement: undefined,
    },
  ],
});

const FOLLOW_INTERVAL_MS = 1000;
const reload = vi.fn();
const addToast = vi.fn((_toast: { title: string }) => ({ id: "toast" }));
const readListing = vi.fn<() => Promise<ApiAnswer>>();
const runOperation = vi.fn<() => Promise<ApiAnswer>>();
const authFetch = (_url: string, options?: { method?: string }) =>
  options?.method === "POST" ? runOperation() : readListing();

let store: ReturnType<typeof useModuleStore>;
let actions: ReturnType<typeof useModuleStoreActions>;
let app: App | undefined;

const ModulesPage = defineComponent({
  setup() {
    store = useModuleStore();
    const entries = computed(() =>
      (store.listing.value?.modules ?? []).map((entry) =>
        toModuleStoreEntry(entry),
      ),
    );
    actions = useModuleStoreActions(store, entries);
    onMounted(() => store.start());
    onBeforeUnmount(() => store.stop());
    return () => h("p");
  },
});

const settle = () => vi.advanceTimersByTimeAsync(0);
const media = () => defined(store.listing.value?.modules[0]);

async function openPage(state: MediaState): Promise<void> {
  readListing.mockResolvedValue(listingOf(state));
  ({ app } = mountInBrowser(ModulesPage));
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  for (const [name, value] of Object.entries({ computed, ref, watch }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("location", { reload });
  vi.stubGlobal("useIsOwner", () => computed(() => true));
  stubApiData(authFetch);
  const i18n = createI18n({ legacy: false, locale: "en" }).global;
  for (const catalog of [core, layout]) i18n.mergeLocaleMessage("en", catalog);
  vi.stubGlobal("useI18n", () => ({ t: i18n.t }));
  vi.stubGlobal("getPluginI18n", () => ({ i18n }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useOverlay", () => ({ create: vi.fn() }));
  vi.stubGlobal("useToast", () => ({ add: addToast }));
  vi.stubGlobal("useApiErrorPresenter", useApiErrorPresenter);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each([
  ["stays on the page", false, 1],
  ["has left the page", true, 0],
])(
  "reloads for a finished install only where it started: the owner %s",
  async (_case, hasLeft, reloads) => {
    await openPage({ state: "available" });
    runOperation.mockResolvedValue(listingOf({ state: "busy" }));
    await store.run("install", media());

    let answer: (listing: ApiAnswer) => void = () => {};
    readListing.mockReturnValueOnce(new Promise((done) => (answer = done)));
    await vi.advanceTimersByTimeAsync(FOLLOW_INTERVAL_MS);
    if (hasLeft) app?.unmount();
    answer(listingOf({ state: "active", frontend: "synced" }));
    await settle();
    expect(reload).toHaveBeenCalledTimes(reloads);
  },
);

it("stops following an operation whose start answers after the owner left", async () => {
  await openPage({ state: "available" });
  let answer: (listing: ApiAnswer) => void = () => {};
  runOperation.mockReturnValueOnce(new Promise((done) => (answer = done)));
  const running = store.run("install", media());
  app?.unmount();
  answer(listingOf({ state: "busy" }));
  await running;

  readListing.mockClear();
  await vi.advanceTimersByTimeAsync(3 * FOLLOW_INTERVAL_MS);
  expect(readListing).not.toHaveBeenCalled();
});

/** A refusal as the fetch rejects with it: its body is the error key. */
const refusal = (key: string) =>
  Object.assign(new Error("409 Conflict"), {
    response: { status: 409, _data: key },
    data: key,
  });

it("says why the store refused an operation", async () => {
  await openPage({ state: "disabled", installedVersion: "1.0.0" });
  runOperation.mockRejectedValue(refusal("error.store_busy"));
  await actions.runStoreAction("enable", toModuleStoreEntry(media()));
  expect(addToast.mock.calls.map(([toast]) => toast.title)).toEqual([
    "Another module is being changed. Try again once it is done.",
  ]);
});

describe("a refusal because the module changed in the meantime", () => {
  it.each([
    ["shows the module as it is now", listingOf({ state: "active" }), "active"],
    ["keeps its reason when the listing cannot be read", null, "disabled"],
  ])("%s", async (_case, served, state) => {
    await openPage({ state: "disabled", installedVersion: "1.0.0" });
    if (served) readListing.mockResolvedValue(served);
    else readListing.mockRejectedValue(new Error("502 Bad Gateway"));
    runOperation.mockRejectedValue(refusal("error.store_invalid_state"));
    await actions.runStoreAction("enable", toModuleStoreEntry(media()));
    await settle();
    expect(media().state).toBe(state);
    expect(addToast.mock.calls.map(([toast]) => toast.title)).toEqual([
      "The module changed in the meantime. The list is up to date again.",
    ]);
  });
});
