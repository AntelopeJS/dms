import { computed, readonly, ref, watch, type Ref } from "vue";
import { vi } from "vitest";
import { usePreferences } from "../../layers/dms-core/app/composables/user/usePreferences";

/**
 * Stubs the Vue reactivity globals, `usePreferences`, and `useDmsCookie` over a
 * single cookie ref (returning that ref when none is passed).
 */
export function stubPreferences(cookie: Ref<string> = ref("")): Ref<string> {
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("readonly", readonly);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("usePreferences", usePreferences);
  vi.stubGlobal("useDmsCookie", () => cookie);
  return cookie;
}
