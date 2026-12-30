import { computed, ref } from "vue";
import { vi } from "vitest";
import { router as inertiaRouter } from "@inertiajs/vue3";

/** Stubs the shared globals read by PeriodSelector tests (except `useI18n`). */
export function stubPeriodSelectorGlobals(): void {
  vi.spyOn(inertiaRouter, "replace").mockImplementation(() => {});
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref({ weekStart: 1 }) }));
  vi.stubGlobal("useComponentEvent", () => ({}));
  vi.stubGlobal("useWatch", () => ({}));
  vi.stubGlobal("useDmsRoute", () => ({ query: {} }));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("usePreferences", () => ({
    getPreference: <T>(_key: string, fallback?: T) => fallback,
    setPreference: () => undefined,
  }));
}
