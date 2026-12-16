import * as vue from "vue";
import { afterEach, expect, it, vi } from "vitest";
import StudioAppWrapper from "../layers/dms-layout/app/entries/components/layout/StudioAppWrapper";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("registers the Studio's app wrapper with the shell (fails when the Studio's atom defaults stop at its layout and its toasts take the platform's button variant)", async () => {
  vi.stubEnv("DEV", false);
  const engine = await import("#dms/frontend-module");
  Object.entries({ ...vue, ...engine }).forEach(([name, value]) => {
    vi.stubGlobal(name, value);
  });
  const { default: frontendModule } = await import("../dms.frontend");
  await engine.setupFrontendModules([
    {
      module: {
        async setup(sdk) {
          await frontendModule.setup({
            ...sdk,
            registerPlugin: () => undefined,
            registerComponent: () => undefined,
            registerLayout: () => undefined,
          });
        },
      },
      options: { public: {} },
    },
  ]);
  expect(engine.getDmsAppWrappers()).toContain(StudioAppWrapper);
});
