// @vitest-environment jsdom
import * as vue from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DmsFrontendModule, DmsFrontendSdk } from "#dms/frontend-module";

/** The global middleware the dms frontend module registers, by name. */
async function globalMiddleware(): Promise<string[]> {
  const engine = await import("#dms/frontend-module");
  Object.entries({ ...vue, ...engine }).forEach(([name, value]) => {
    vi.stubGlobal(name, value);
  });
  const { default: frontendModule } = await import("../dms.frontend");
  const names: string[] = [];
  const probe: DmsFrontendModule = {
    async setup(sdk: DmsFrontendSdk) {
      await frontendModule.setup({
        ...sdk,
        registerMiddleware: (name, _middleware, options) => {
          if (options?.global) names.push(name);
        },
      });
    },
  };
  await engine.setupFrontendModules([
    { module: probe, options: { public: {} } },
  ]);
  return names;
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the dms frontend module in development", () => {
  it("runs the Studio's return middleware on every navigation (fails on a middleware file the module never registers, which leaves Back to app on the home page)", async () => {
    expect(await globalMiddleware()).toContain("studio-return");
  });
});
