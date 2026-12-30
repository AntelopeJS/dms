// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupDmsFrontendModule } from "./helpers/dms-frontend-setup";

/** The global middleware the dms frontend module registers, by name. */
async function globalMiddleware(): Promise<string[]> {
  const names: string[] = [];
  await setupDmsFrontendModule({
    registerMiddleware: (name, _middleware, options) => {
      if (options?.global) names.push(name);
    },
  });
  return names;
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the dms frontend module in development", () => {
  it("runs the Studio's return middleware on every navigation (fails on a middleware file the module never registers, which leaves App on the home page)", async () => {
    expect(await globalMiddleware()).toContain("studio-return");
  });
});
