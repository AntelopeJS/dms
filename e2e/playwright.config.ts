import { defineConfig } from "@playwright/test";
import { e2eConfig } from "@antelopejs/dms/e2e";

/** Vue warns of a hydration mismatch in a development build only, and the reference check runs on its own config, in a pinned browser. */
export default defineConfig(e2eConfig(), {
  testIgnore: ["mockup-hydration.spec.ts", "reference/**"],
});
