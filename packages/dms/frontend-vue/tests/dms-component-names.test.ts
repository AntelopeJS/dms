import { afterEach, describe, expect, it, vi } from "vitest";
import { dmsRegistrations } from "../scripts/check-dms-components.mjs";
import { setupDmsFrontendModule } from "./helpers/dms-frontend-setup";

async function productionRegistrations(): Promise<{
  components: Set<string>;
  layouts: Set<string>;
}> {
  vi.stubEnv("DEV", false);
  const components = new Set<string>();
  const layouts = new Set<string>();
  await setupDmsFrontendModule({
    registerPlugin: () => undefined,
    registerComponent: (name) => components.add(`Dms${name}`),
    registerLayout: (name) => layouts.add(name),
  });
  return { components, layouts };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the DMS component check", () => {
  it("knows exactly the components and layouts dms.frontend.ts registers in production", async () => {
    expect(dmsRegistrations()).toEqual(await productionRegistrations());
  }, 20000);
});
