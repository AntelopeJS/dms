import { vi } from "vitest";
import { computed, onMounted, provide, ref, toRef } from "vue";
import {
  PAGE_FILL_HEIGHT_CLASSES,
  providePageFillHeight,
} from "../../layers/dms-layout/app/composables/layout/usePageFillHeight";
import {
  HTTP_FORBIDDEN,
  HTTP_NOT_FOUND,
  HTTP_SERVICE_UNAVAILABLE,
  HTTP_UNAUTHORIZED,
} from "../../layers/dms-core/app/utils/http-status";

/** Installs the global runtime stubs needed to mount `error.vue`. */
export function installErrorPageRuntime(): void {
  Object.entries({
    computed,
    ref,
    onMounted,
    provide,
    toRef,
    PAGE_FILL_HEIGHT_CLASSES,
    providePageFillHeight,
    HTTP_FORBIDDEN,
    HTTP_NOT_FOUND,
    HTTP_SERVICE_UNAVAILABLE,
    HTTP_UNAUTHORIZED,
  }).forEach(([key, value]) => vi.stubGlobal(key, value));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsRouter", () => ({ back: vi.fn() }));
  vi.stubGlobal("useHomepage", () => "/");
  vi.stubGlobal("useColorModePreference", () => ref("light"));
  vi.stubGlobal("useForcedColorMode", () => ref(undefined));
  vi.stubGlobal("useForcedColorModeReason", () => ref(undefined));
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: ref(false) }));
  vi.stubGlobal("useUserLanguage", () => ({ changeLanguage: vi.fn() }));
  vi.stubGlobal("useUniqueLocales", () => ({ uniqueLocales: ref([]) }));
  vi.stubGlobal("useFooterLinks", () => ({ links: ref([]) }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDmsAppConfig", () => ({
    branding: { footer: { localeSwitcher: false } },
  }));
  vi.stubGlobal("useSessionRecovery", () => ({
    loggedIn: ref(true),
    reconcileSession: vi.fn(),
    redirectToAuth: vi.fn(),
  }));
}
