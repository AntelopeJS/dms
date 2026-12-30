// @vitest-environment jsdom
import { computed, createApp } from "vue";
import { createI18n } from "vue-i18n";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DmsAppContext, DmsPluginSetup } from "#dms/frontend-module";
import { setupDmsFrontendModule } from "./helpers/dms-frontend-setup";

async function clientPlugins(): Promise<DmsPluginSetup[]> {
  const registered: DmsPluginSetup[] = [];
  await setupDmsFrontendModule({
    registerPlugin: (setup, options) => {
      if (options?.clientOnly) registered.push(setup);
    },
  });
  return registered;
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the dev-only plugins of the dms frontend module", () => {
  it("run through the app context once their file has loaded", async () => {
    const app = createApp({});
    let contextRuns = 0;
    const context: DmsAppContext = {
      vueApp: app,
      provide: () => undefined,
      runWithContext: (callback) => {
        contextRuns += 1;
        return app.runWithContext(callback);
      },
      hook: () => undefined,
      $i18n: Object.assign(createI18n({ legacy: false }).global, {
        locales: computed(() => []),
        setLocale: async () => undefined,
      }),
    };

    const [devReload, devErrorLog] = await clientPlugins();
    for (const setup of [devReload, devErrorLog])
      await Promise.resolve(setup(context)).catch(() => undefined);

    expect(contextRuns).toBe(2);
  });
});
