import rendererGlobals from "@antelopejs/dms-frontend/eslint-globals";
import { antelopeNuxtConfig } from "@antelopejs/tooling-configs/eslint";
import { fileURLToPath } from "node:url";
import globals from "globals";
import dmsGlobals from "./eslint-globals.generated.mjs";
import dmsLayers from "./scripts/eslint-public-components.mjs";
import {
  LIBRARY_VARIABLES,
  declaredVariables,
} from "./scripts/layer-variables.mjs";
import dms from "@antelopejs/dms-eslint-plugin";

export default antelopeNuxtConfig()
  .append(
    dms.configs.recommended,
    {
      settings: {
        dms: {
          variables: [
            ...LIBRARY_VARIABLES,
            ...declaredVariables(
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
