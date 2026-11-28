import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { useUniqueLocales } from "../layers/dms-core/app/composables/translation/useUniqueLocales";

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useI18n", () => ({
    locales: ref([
      { code: "en", name: "English" },
      { code: "fr", name: "français" },
      { code: "fr", name: "français" },
      { code: "xx" },
    ]),
  }));
});

afterEach(() => vi.unstubAllGlobals());

it('lists each language once, named with an upper-case initial (fails when a picker reads "français" beside "English")', () => {
  expect(useUniqueLocales().uniqueLocales.value).toEqual([
    { code: "en", name: "English" },
    { code: "fr", name: "Français" },
    { code: "xx" },
  ]);
});
