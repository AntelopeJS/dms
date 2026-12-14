import { defineConfig } from "@playwright/test";
import { e2eConfig } from "@antelopejs/dms/e2e";

/** Vue warns of a hydration mismatch in a development build only. */
export default defineConfig(e2eConfig(), {
  testIgnore: "mockup-hydration.spec.ts",
});
