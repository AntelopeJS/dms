import rendererGlobals from "@antelopejs/dms-frontend/eslint-globals";
import { antelopeNuxtConfig } from "@antelopejs/tooling-configs/eslint";
import { fileURLToPath } from "node:url";
import globals from "globals";
import dmsGlobals from "./eslint-globals.generated.mjs";
import dmsLayers from "./scripts/eslint-public-components.mjs";
import dms, { variablesDeclaredIn } from "@antelopejs/dms-eslint-plugin";

/**
 * The variables libraries set at run time, which no stylesheet of the layer
 * declares: Reka UI's, and the toaster's of Nuxt UI.
 */
const LIBRARY_VARIABLES = ["--reka-*", "--front-height"];

export default antelopeNuxtConfig()
  .append(
    dms.configs.recommended,
    {
      settings: {
        dms: {
          variables: [
            ...LIBRARY_VARIABLES,
            ...variablesDeclaredIn(
              fileURLToPath(new URL("layers", import.meta.url)),
            ),
          ],
        },
      },
    },
    {
      files: ["**/*.{js,mjs,cjs,ts,vue}"],
      languageOptions: {
        parserOptions: { lib: ["esnext", "dom", "dom.iterable"] },
        globals: {
          ...globals.browser,
          ...globals.node,
          ...rendererGlobals,
          ...dmsGlobals,
        },
      },
      rules: {
        "no-undef": "error",
        "vue/attributes-order": "error",
        "no-restricted-imports": [
          "error",
          {
            paths: [
              {
                name: "jsonwebtoken",
                importNames: ["decode", "default"],
                message:
                  "decode() reads a forged token. Take the claims from verifiedSessionClaims() or from the route guard request context.",
              },
            ],
          },
        ],
      },
    },
  )
  .append({
    files: ["layers/**/*.{ts,vue}"],
    plugins: { "dms-layers": dmsLayers },
    rules: { "dms-layers/no-public-component-import": "error" },
  });
