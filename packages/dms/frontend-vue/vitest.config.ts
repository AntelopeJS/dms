import { defineConfig } from "vitest/config";
import { testTimeouts } from "@antelopejs/tooling-configs/vitest";
import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import ui from "@nuxt/ui/vite";
import { backendBoundary } from "./build/backend-boundary.ts";
import { customerFileViewer } from "./build/customer-file-viewer.ts";
import { publicComponentsRegistry } from "./tests/helpers/public-components-registry.ts";

export default defineConfig({
  plugins: [
    backendBoundary(),
    customerFileViewer(),
    vue(),
    publicComponentsRegistry(),
    ui({
      router: "inertia",
      dts: false,
      autoImport: false,
      components: false,
      icon: { clientBundle: { scan: true } },
    }),
  ],
  resolve: {
    alias: {
      "#dms-core": resolve(__dirname, "layers/dms-core"),
      "#dms-ui": resolve(__dirname, "layers/dms-ui"),
      "#dms-layout": resolve(__dirname, "layers/dms-layout"),
      "#dms-auth": resolve(__dirname, "layers/dms-auth"),
      "#dms-onboarding": resolve(__dirname, "layers/dms-onboarding"),

      "#dms/frontend-module": resolve(
        __dirname,
        "node_modules/@antelopejs/dms-frontend/templates/vue/frontend-module.ts",
      ),

      "#dms/frontend-build": resolve(
        __dirname,
        "node_modules/@antelopejs/dms-frontend/templates/vue/frontend-build.ts",
      ),

      "#dms/server": resolve(
        __dirname,
        "node_modules/@antelopejs/dms-frontend/templates/vue/server-module.ts",
      ),
      "virtual:dms-design/public": resolve(
        __dirname,
        "tests/fixtures/dms-design-public.ts",
      ),
      "virtual:dms-design/settings": resolve(
        __dirname,
        "tests/fixtures/dms-design-settings.ts",
      ),
      "virtual:dms-design/resolved": resolve(
        __dirname,
        "tests/fixtures/dms-design-resolved.ts",
      ),
      "#shortcuts-aggregated": resolve(
        __dirname,
        "tests/fixtures/aggregatedShortcuts.ts",
      ),
      "virtual:dms-design": resolve(__dirname, "tests/fixtures/dms-design.ts"),
    },
  },
  esbuild: {
    tsconfigRaw: "{}",
  },
  test: {
    ...testTimeouts,
    env: { TZ: "UTC" },
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts", "tests/**/*.untyped.test.js"],
  },
});
