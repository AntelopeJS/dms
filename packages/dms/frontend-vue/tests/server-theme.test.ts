import { createI18n } from "vue-i18n";
import { computed, createApp, isReactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Whether Nuxt UI's theme answers through Vue's reactivity once the plugin ran in a render. */
async function isThemeReactive(isServer: boolean): Promise<boolean> {
  vi.stubEnv("SSR", isServer);
  const { defineDmsPlugin } = await import("#dms/frontend-module");
  vi.stubGlobal("defineDmsPlugin", defineDmsPlugin);
  const { default: serverTheme } =
    await import("../layers/dms-ui/app/plugins/server-theme");
  const { useAppConfig } =
    await import("@nuxt/ui/runtime/vue/composables/useAppConfig.js");
  const app = createApp({});
  await serverTheme({
    vueApp: app,
    provide: () => undefined,
    runWithContext: (callback) => app.runWithContext(callback),
    hook: () => undefined,
    $i18n: Object.assign(createI18n({ legacy: false }).global, {
      locales: computed(() => []),
      setLocale: async () => undefined,
    }),
  });
  return isReactive(useAppConfig().ui);
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Nuxt UI's theme", () => {
  it("is plain on the server (fails when each component of a render reads its theme through proxies)", async () => {
    expect(await isThemeReactive(true)).toBe(false);
  });

  it("stays reactive in the browser (fails when a page's edit of the app config no longer reaches the components)", async () => {
    expect(await isThemeReactive(false)).toBe(true);
  });
});
