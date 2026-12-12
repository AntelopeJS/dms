# CI config and docs

| You changed | Run |
| --- | --- |
| `checks/*.mjs` (the CI selector and gate) | `node --test --test-concurrency=4 checks/<file>.test.mjs` |
| `.github/workflows/*.yml` | `pnpm run sync:check`. Sync writes `ci.yml`'s caller, `verdict`, runners, pins and concurrency: change `@antelopejs/tooling-configs` for those, never by hand |
| Docs under `packages/*/docs` or the docs catalog | `pnpm --dir packages/dms docs:catalog:check` |
| A guardrail file (`guardrails.*.json`) | `pnpm run suppressions` for suppressions; budgets are read by the tests |
