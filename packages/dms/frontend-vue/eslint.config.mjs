import rendererGlobals from "@antelopejs/dms-frontend/eslint-globals";
import { antelopeNuxtConfig } from "@antelopejs/tooling-configs/eslint";
import { fileURLToPath } from "node:url";
import globals from "globals";
import dmsGlobals from "./eslint-globals.generated.mjs";
import dmsLayers from "./scripts/eslint-public-components.mjs";
import dms, { variablesDeclaredIn } from "@antelopejs/dms-eslint-plugin";

/**
 * The variable Nuxt UI's toaster sets at run time, which no stylesheet of the
 * layer declares.
 */
const LIBRARY_VARIABLES = ["--front-height"];

const FORGED_TOKEN_PATH = {
  name: "jsonwebtoken",
  importNames: ["decode", "default"],
  message:
    "decode() reads a forged token. Take the claims from verifiedSessionClaims() or from the route guard request context.",
};

const DMS_TV_PATH = {
  name: "tailwind-variants",
  importNames: ["tv", "createTV"],
  message:
    "tailwind-variants' own tv() merges with tailwind-merge's default config, which files border-thin as a color utility and keeps rounded-md beside rounded-pill. Import tv from the DMS: #dms-ui/app/entries/utils/tv, or layers/dms-ui/app/build/utils/tv inside the dms-ui layer.",
};

const PORTAL_MESSAGE =
  "A menu, a popover or a select list opens through the page's portal. A card that blurs its backdrop is the containing block of whatever is fixed inside it, so a list that stays in the card is cut by its overflow and covered by the next card.";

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
          { paths: [FORGED_TOKEN_PATH, DMS_TV_PATH] },
        ],
      },
    },
  )
  .append(
    {
      files: ["layers/**/*.{ts,vue}"],
      plugins: { "dms-layers": dmsLayers },
      rules: { "dms-layers/no-public-component-import": "error" },
    },
    {
      files: ["layers/**/*.vue"],
      rules: {
        "vue/no-restricted-static-attribute": [
          "error",
          { key: "portal", message: PORTAL_MESSAGE },
        ],
        "vue/no-restricted-v-bind": [
          "error",
          { argument: "portal", message: PORTAL_MESSAGE },
        ],
      },
    },
    {
      files: ["layers/dms-ui/app/build/utils/tv.ts"],
      rules: {
        "no-restricted-imports": ["error", { paths: [FORGED_TOKEN_PATH] }],
      },
    },
  );
