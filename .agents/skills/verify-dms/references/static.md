# Static checks

| You changed | Run |
| --- | --- |
| Any `.ts`, `.mjs` or `.js` file | `pnpm exec oxlint <files>` and `pnpm exec oxfmt --check <files>` |
| A `.vue` file or a file under `packages/dms/frontend-vue` | `cd packages/dms/frontend-vue && pnpm exec eslint <files>` (ESLint and Prettier own the Vue layer, not oxlint) |
| A type, a signature or an export of `packages/interface-dms` | `pnpm --dir packages/interface-dms typecheck` |
| A type, a signature or an export of `packages/dms` | `pnpm --dir packages/dms typecheck` |
| A lint directive, `@ts-expect-error` or `SAFETY:` comment | `pnpm run suppressions`; after removing one, `pnpm run suppressions:update` and commit `guardrails.suppressions.json` |

When a change touches several packages, run one row per package.
