import * as vue from "vue";
import { vi } from "vitest";
import type { DmsFrontendModule, DmsFrontendSdk } from "#dms/frontend-module";

/**
 * Stubs Vue and DMS engine globals, imports `dms.frontend.ts`, and runs its
 * `setup` with the supplied SDK overrides.
 */
export async function setupDmsFrontendModule(
  overrides: Partial<DmsFrontendSdk> = {},
) {
  const engine = await import("#dms/frontend-module");
  for (const [name, value] of Object.entries({ ...vue, ...engine })) {
    vi.stubGlobal(name, value);
  }
  const { default: frontendModule } = await import("../../dms.frontend");
  const probe: DmsFrontendModule = {
    async setup(sdk: DmsFrontendSdk) {
      await frontendModule.setup({ ...sdk, ...overrides });
    },
  };
  await engine.setupFrontendModules([
    { module: probe, options: { public: {} } },
  ]);
  return engine;
}
