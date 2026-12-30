import { createApp, nextTick, ref, type Ref } from "vue";
import { router as inertiaRouter } from "@inertiajs/vue3";
import { vi } from "vitest";
import { sharedDmsState, type StateValue } from "../state-stub";
import { dmsAppContext } from "../fixtures/dmsAppContext";
import { useSiteLayout } from "../../layers/dms-core/app/composables/page/useSiteLayout";
import { useTrailingDeduper } from "../../layers/dms-core/app/composables/useTrailingDeduper";
import { createTrailingDeduper } from "../../layers/dms-core/app/utils/trailingDeduper";

vi.stubGlobal("defineDmsPlugin", <Setup>(setup: Setup) => setup);
const { default: setUpMenuSync } =
  await import("../../layers/dms-layout/app/plugins/dms-menu-sync.client");

export interface ServerMenu {
  siteLayout: { pages: object; categories: object };
  siteLayoutTree: Array<{ name: string }>;
  quickActions: object;
  modules: object;
  isOwner: boolean;
}

const STATE_KEYS: ReadonlyArray<readonly [keyof ServerMenu, string]> = [
  ["siteLayout", "dms-siteLayout"],
  ["siteLayoutTree", "dms-pageTree"],
  ["quickActions", "dms-quickActions"],
  ["modules", "dms-modules"],
  ["isOwner", "dms-isOwner"],
];

export function menuOf(...entries: string[]): ServerMenu {
  return {
    siteLayout: { pages: {}, categories: {} },
    siteLayoutTree: entries.map((name) => ({ name })),
    quickActions: {},
    modules: {},
    isOwner: false,
  };
}

export async function settleMenuSync(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

export interface MenuSyncHarnessOptions {
  onReload?: (loadPage: () => void) => void;
  errorRef?: Ref<{ statusCode: number } | null>;
}

/** Installs the stubs shared by menu-sync plugin tests and returns a mutable harness. */
export function installMenuSyncRuntime(options: MenuSyncHarnessOptions = {}) {
  const state = new Map<string, Ref<StateValue>>();
  const authFetch = vi.fn();
  const sessionId = ref<string | undefined>(undefined);
  const errorRef = options.errorRef ?? ref<{ statusCode: number } | null>(null);
  let server = menuOf();

  function loadPage(): void {
    const served = structuredClone(server);
    for (const [field, key] of STATE_KEYS) {
      sharedDmsState(state)(key, () => undefined).value = served[field];
    }
  }

  const app = {};
  vi.stubGlobal("useDmsApp", () => app);
  vi.stubGlobal("useDmsState", sharedDmsState(state));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useSiteLayout", useSiteLayout);
  vi.stubGlobal("useTrailingDeduper", useTrailingDeduper);
  vi.stubGlobal("createTrailingDeduper", createTrailingDeduper);
  vi.stubGlobal("usePermissions", () => ({
    fetchPermissions: () => Promise.resolve(),
  }));
  vi.stubGlobal("useDmsError", () => errorRef);
  vi.stubGlobal("useUserRealtime", () => ({
    sessionId,
    menuTopics: ref(["menu:tenant:t1"]),
    subscribe: () => () => undefined,
  }));
  authFetch.mockImplementation((url: string) =>
    url === "/dms/sitelayout"
      ? Promise.resolve(structuredClone(server))
      : Promise.reject(new Error(`unexpected ${url}`)),
  );
  vi.spyOn(inertiaRouter, "flushAll").mockImplementation(() => undefined);
  const reload = vi.spyOn(inertiaRouter, "reload").mockImplementation(() => {
    if (options.onReload) options.onReload(loadPage);
    else loadPage();
  });

  return {
    authFetch,
    sessionId,
    reload,
    loadPage,
    setServer: (next: ServerMenu) => {
      server = next;
    },
    start: () => setUpMenuSync(dmsAppContext(createApp({}))),
  };
}
