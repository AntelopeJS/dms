# Static checks

| You changed | Run |
| --- | --- |
| Any `.ts`, `.mjs` or `.js` file | `pnpm exec oxlint <files>` and `pnpm exec oxfmt --check <files>` |
| A `.vue` file or a file under `packages/dms/frontend-vue` | `cd packages/dms/frontend-vue && pnpm exec eslint <files>` (ESLint and Prettier own the Vue layer, not oxlint) |
| Imports, exports, new files or module boundaries | `pnpm run deps`, `pnpm run knip`, and `pnpm run size` |
| Client entry, plugins or routes under `packages/dms/frontend-vue` (e.g. `dms.frontend.ts`, `deferred-plugins.ts`) | `pnpm --dir packages/dms/playground frontend:build && node checks/entry-weight.mjs packages/dms/playground/.dms-frontend` (after building `packages/dms` and `packages/dms/playground`) |
| A type, a signature or an export of `packages/interface-dms` | `pnpm --dir packages/interface-dms typecheck` |
| A type, a signature or an export of `packages/dms` | `pnpm --dir packages/dms typecheck` |
| A lint directive, `@ts-expect-error` or `SAFETY:` comment | `pnpm run suppressions`; after removing one, `pnpm run suppressions:update` and commit `guardrails.suppressions.json` |

When a change touches several packages, run one row per package.
