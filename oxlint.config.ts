import { existsSync, readdirSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import {
  ANTELOPE_IGNORE_PATTERNS,
  antelopePreset,
} from "@antelopejs/tooling-configs/oxc/lint";
import { defineConfig } from "oxlint";

const AGENT_SKILLS = realpathSync(join(import.meta.dirname, ".agents/skills"));
const CLAUDE_SKILLS = join(import.meta.dirname, ".claude/skills");

/**
 * The `.claude/skills` links into `.agents/skills`. The lint already reads each
 * target under `.agents`, so through the link it would report every finding twice.
 */
const CLAUDE_SKILL_LINKS = readdirSync(CLAUDE_SKILLS, { withFileTypes: true })
  .filter((entry) => {
    const link = join(CLAUDE_SKILLS, entry.name);
    return (
      entry.isSymbolicLink() &&
      existsSync(link) &&
      realpathSync(link).startsWith(AGENT_SKILLS + sep)
    );
  })
  .flatMap((entry) => [
    `.claude/skills/${entry.name}`,
    `.claude/skills/${entry.name}/**`,
  ]);

/**
 * Reaching the runtime root from a leaf creates an evaluation cycle for
 * consumers entering through another interface subpath.
 */
const DMS_ROOT_IMPORT =
  "The package root re-imports the whole module graph; from any file reachable through an interface subpath this creates an evaluation cycle that crashes consumers. Import from the leaf module that defines the symbol (runtime config lives in src/config.ts).";

const DMS_ROOT_PATHS = [
  { name: "../index", message: DMS_ROOT_IMPORT },
  { name: "../../index", message: DMS_ROOT_IMPORT },
  { name: "../../../index", message: DMS_ROOT_IMPORT },
  { name: "../../../../index", message: DMS_ROOT_IMPORT },
  { name: "@antelopejs/dms", message: DMS_ROOT_IMPORT },
];

/** Literal paths alone miss directory imports and explicit .js suffixes. */
const DMS_ROOT_PATTERNS = [
  {
    regex: String.raw`^\.\.(/\.\.)*(/index(\.js)?)?$`,
    message: DMS_ROOT_IMPORT,
  },
  {
    regex: String.raw`^@antelopejs/dms(/index(\.js)?)?$`,
    message: DMS_ROOT_IMPORT,
  },
];

/** The interface root re-exports the module graph and creates the same cycle. */
const INTERFACE_ROOT_IMPORT =
  "The package root re-exports the whole interface; from a module a consumer can enter through a subpath this creates an evaluation cycle that crashes them. Import from the leaf module that defines the symbol.";

const BASE_BARREL =
  "The `base` barrel pulls in table-view, which imports interface files back; importing the barrel from another interface file creates an evaluation-order cycle for consumers entering through a subpath. Import the defining `base` submodule instead (e.g. base/layouts, base/table-view).";

const INTERFACE_ROOT_PATHS = [
  { name: "../index", message: INTERFACE_ROOT_IMPORT },
  { name: "../../index", message: INTERFACE_ROOT_IMPORT },
  { name: "../../../index", message: INTERFACE_ROOT_IMPORT },
  { name: "../../../../index", message: INTERFACE_ROOT_IMPORT },
  { name: "@antelopejs/interface-dms", message: INTERFACE_ROOT_IMPORT },
  { name: "@antelopejs/interface-dms/base", message: BASE_BARREL },
  { name: "../base", message: BASE_BARREL },
  { name: "../../base", message: BASE_BARREL },
  { name: "./base", message: BASE_BARREL },
];

const INTERFACE_ROOT_PATTERNS = [
  {
    regex: String.raw`^\.\.(/\.\.)*(/index(\.js)?)?$`,
    message: INTERFACE_ROOT_IMPORT,
  },
  {
    regex: String.raw`^@antelopejs/interface-dms(/index(\.js)?)?$`,
    message: INTERFACE_ROOT_IMPORT,
  },
];

/**
 * A token's claims are read only once its signature checks out. The default
 * import is banned too: `jwt.decode()` reaches the same function.
 */
const JWT_DECODE = {
  name: "jsonwebtoken",
  importNames: ["decode", "default"],
  message:
    "decode() reads a forged token. Take the claims from verifiedSessionClaims() or from the route guard request context.",
};

/**
 * A token is signed and verified in `utils/hs256-token.ts` alone, which pins
 * HS256, and `dms-auth/token-secret.ts` builds the user token on it. A second `jsonwebtoken` import is a second place that can skip
 * the pin. Tests import it to forge tokens.
 */
const JWT_ONE_MODULE = {
  name: "jsonwebtoken",
  message:
    "Sign and verify tokens through signToken() and verifyToken() in utils/hs256-token.ts, the only module that imports jsonwebtoken.",
};

/**
 * Only `user.owner`, or a permissions resolver, puts `*` in a permission set.
 * `permissions.ts` alone reads it, through `GrantsEveryPermission`, which
 * `HasPermission` calls first.
 */
const WILDCARD_GRANT_READ = {
  selector:
    'CallExpression[callee.property.name=/^(has|includes)$/]:matches([arguments.0.name=/^(WILDCARD_PERMISSION|ALL_PERMISSIONS)$/], [arguments.0.value="*"])',
  message:
    "A stored '*' grants nothing since #949. Call HasPermission(user, id), or read ownership from user.owner / isPlatformOwner.",
};

const VALIDATION_SENTENCE = {
  selector:
    ":matches(CallExpression[callee.property.name=/^(min|max|length|gt|gte|lt|lte|multipleOf|regex|email|url|uuid|refine|nonempty|int|nonnegative|positive)$/], Property[key.name=/^(message|error)$/]) > Literal[value=/\\s/]",
  message:
    "A validation rule's message is a translation key (VALIDATION_KEYS or an existing $dms key), never an English sentence.",
};

/**
 * The builder engine reads a value from source in `constant-value.ts` alone, so
 * a spelling it learns (a constant, an enum member, a template) reaches every
 * reader that takes more than a literal.
 */
const BUILDER_ENGINE = "packages/dms/src/implementations/dms-builder/engine";

const SOURCE_VALUE_READ = {
  selector: "CallExpression[callee.property.name='getLiteralValue']",
  message:
    "Read a source value through constant-value.ts: stringConstant for any spelling, literalString or literalScalar for a literal alone.",
};

/**
 * The one browser exception: `hasPermission` cannot import `permissions.ts`.
 * `frontend-vue/tests/permissions-wildcard-parity.test.ts` holds it to
 * `GrantsEveryPermission`.
 */
const BROWSER_WILDCARD_COPY =
  "packages/dms/frontend-vue/layers/dms-core/app/composables/auth/usePermissions.ts";

/** A discarded promise must handle its own rejection before it reaches Node. */
const FLOATING_PROMISES = ["error", { ignoreVoid: false }] as const;

export default defineConfig({
  extends: [antelopePreset({ importSorting: false })],
  ignorePatterns: [
    ...ANTELOPE_IGNORE_PATTERNS,
    ...CLAUDE_SKILL_LINKS,
    "packages/dms/playground/frontend-vue/app/plugins/app-widget-demo.ts",
    "packages/dms/playground/frontend-vue/app/plugins/command-palette-assistant-demo.client.ts",
    "packages/dms/playground/frontend-vue/app/plugins/command-palette-source-demo.client.ts",
    "packages/dms/playground/frontend-vue/app/plugins/dms-page-setup-demo.client.ts",
    "packages/dms/playground/frontend-vue/app/plugins/feature-palette-source.client.ts",
    "packages/dms/playground/frontend-vue/app/plugins/flag-display.ts",
    "packages/dms/playground/frontend-vue/app/plugins/header-action-demo.client.ts",
    "packages/dms/playground/frontend-vue/app/plugins/page-validation-demo.ts",
    "packages/dms/playground/frontend-vue/app/plugins/quick-action-ping.client.ts",
    "packages/dms/playground/frontend-vue/app/plugins/side-panel-demo.ts",
    "packages/dms/playground/frontend-vue/app/plugins/sidebar-widget-demo.ts",
    "packages/dms/playground/frontend-vue/app/plugins/sign-in-links-demo.ts",
    "packages/dms/playground/frontend-vue/app/plugins/table-view-cards-display.ts",
    "packages/dms/playground/frontend-vue/app/composables/usePageSetupLog.ts",
    "packages/dms/playground/frontend-vue/app/composables/usePlaygroundPaletteSource.ts",
    "packages/dms/playground/frontend-vue/app/composables/useSidePanelDemo.ts",
    "packages/dms/playground/frontend-vue/app/components/custom/BlockWiringPanel.vue",
    "packages/dms/playground/frontend-vue/app/components/custom/ModuleToolkit.vue",
    "packages/dms/playground/frontend-vue/app/components/custom/SlotFrame.vue",
    "packages/dms/playground/frontend-vue/app/components/chrome/PlaygroundOverlayBubble.vue",
  ],
  options: {
    typeAware: true,
  },
  jsPlugins: ["./checks/oxlint-plugin.mjs"],
  rules: {
    "typescript/no-floating-promises": FLOATING_PROMISES,
    "eslint/no-restricted-imports": ["error", { paths: [JWT_DECODE] }],
  },
  overrides: [
    {
      files: ["packages/**/*.ts", "packages/**/*.vue"],
      excludeFiles: [
        "packages/interface-dms/src/permissions.ts",
        BROWSER_WILDCARD_COPY,
      ],
      rules: { "dms/no-restricted-syntax": ["error", WILDCARD_GRANT_READ] },
    },
    {
      files: [`${BUILDER_ENGINE}/**/*.ts`],
      excludeFiles: [`${BUILDER_ENGINE}/constant-value.ts`],
      rules: {
        "dms/no-restricted-syntax": [
          "error",
          WILDCARD_GRANT_READ,
          SOURCE_VALUE_READ,
        ],
      },
    },
    {
      files: ["packages/dms/src/validation/**/*.ts"],
      rules: {
        "dms/no-restricted-syntax": [
          "error",
          WILDCARD_GRANT_READ,
          VALIDATION_SENTENCE,
        ],
      },
    },
    {
      files: ["packages/dms/**"],
      rules: {
        "eslint/no-restricted-imports": [
          "error",
          {
            paths: [...DMS_ROOT_PATHS, JWT_DECODE],
            patterns: DMS_ROOT_PATTERNS,
          },
        ],
      },
    },
    {
      files: ["packages/dms/src/**/*.ts"],
      excludeFiles: [
        "packages/dms/src/utils/hs256-token.ts",
        "packages/dms/src/test/**",
      ],
      rules: {
        "eslint/no-restricted-imports": [
          "error",
          {
            paths: [...DMS_ROOT_PATHS, JWT_ONE_MODULE],
            patterns: DMS_ROOT_PATTERNS,
          },
        ],
      },
    },
    {
      files: ["packages/interface-dms/**"],
      rules: {
        "eslint/no-restricted-imports": [
          "error",
          {
            paths: [...INTERFACE_ROOT_PATHS, JWT_DECODE],
            patterns: INTERFACE_ROOT_PATTERNS,
          },
        ],
      },
    },
  ],
});
