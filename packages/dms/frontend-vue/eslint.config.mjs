import rendererGlobals from "@antelopejs/dms-frontend/eslint-globals";
import { antelopeNuxtConfig } from "@antelopejs/tooling-configs/eslint";
import globals from "globals";
import dmsGlobals from "./eslint-globals.generated.mjs";
import dmsLayers from "./scripts/eslint-public-components.mjs";

export default antelopeNuxtConfig().append({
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
}).append({
  files: ["layers/**/*.{ts,vue}"],
  plugins: { "dms-layers": dmsLayers },
  rules: { "dms-layers/no-public-component-import": "error" },
});
