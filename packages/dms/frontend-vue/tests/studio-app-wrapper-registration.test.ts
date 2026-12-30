import { afterEach, expect, it, vi } from "vitest";
import StudioAppWrapper from "../layers/dms-layout/app/entries/components/layout/StudioAppWrapper";
import { setupDmsFrontendModule } from "./helpers/dms-frontend-setup";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("registers the Studio's app wrapper with the shell (fails when the Studio's atom defaults stop at its layout and its toasts take the platform's button variant)", async () => {
  vi.stubEnv("DEV", false);
  const engine = await setupDmsFrontendModule({
    registerPlugin: () => undefined,
    registerComponent: () => undefined,
    registerLayout: () => undefined,
  });
  expect(engine.getDmsAppWrappers()).toContain(StudioAppWrapper);
});
