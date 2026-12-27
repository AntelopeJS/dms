---
name: verify-dms
description: How to check a change in the dms workspace (@antelopejs/dms, @antelopejs/interface-dms, @antelopejs/interface-dms-builder, the Vue layer, the e2e suite) before you push it, scoped to what you touched. The launch recipe (setup, boot the playground, drive the browser, proof path) and one reference per lane (static checks, backend, Vue layer, browser UI, formal, CI config and docs). Use after you edit code, tests, configs, workflows or docs here, before you commit or push.
---

# Verify a dms change

CI runs every suite on every pull request it selects, and the merge queue runs all of them on the merged result. You run only the check of what you changed, at most 4 test workers, from the repository root unless a reference says otherwise.

Read this entry, then open only the references of the lanes your diff touches. When a change touches several lanes, run each one.

## Serve the app for proof

For screenshots, a recording or a look at a page, do not boot the playground by hand:

- `pnpm run proof:serve -- --port <n> [--design <name>]` boots the seeded playground in the background from a built dashboard, with a dev backend so the studio answers, and an onboarded administrator. It records its PID in `.proof/serve.pid`, copies its boot log to `.proof/serve.log` and stdout, and prints the sign-in and, once the page answers, its URL: the dashboard, or with `--design` the seeded Kora mockup in the studio drawn with that design system (`default`, a preset, or a folder of the playground's `design-systems/`).
- `pnpm run proof:stop` stops it by that PID and waits until every process of the run ended.

It needs a built `dist` (`pnpm --dir packages/dms build`, then `pnpm --dir packages/dms/playground build`) and `mongod` on `PATH` (else set `DMS_E2E_MONGOD`). A first boot builds the dashboard and takes minutes; later boots reuse the build cache.

The live run uses this checkout's builds, so checks and a live run never share one checkout: a build or a test run rewrites the `dist` the run serves. Run the checks in another worktree, or stop the run first.

## Launch recipe

### Setup

Once per checkout: Node from `.nvmrc`, pnpm from `packageManager` through corepack, then `pnpm install --frozen-lockfile`. The TLA+ formal checks also need Java 21 (temurin); without it, leave them to CI.

Leave `DMS_PREBUILT` unset locally: with it set, the tests run the stale `dist`.

### Boot the playground

The playground is `packages/dms/playground`. Build first (`pnpm --dir packages/dms build`, then `pnpm --dir packages/dms/playground build`), then start two long-running processes in the background, each logging to a file under `$TMPDIR`:

1. Backend: `pnpm --dir packages/dms dev` (`ajs project run -w -p playground`). Its first start installs every module and takes minutes. Wait for the log line `No owner exists yet` on a fresh database, which prints the onboarding address; open it and create the administrator.
2. Dashboard: `pnpm --dir packages/dms frontend:dev` (`ajs dms dev`), on `http://localhost:3001`. It finds the backend from `.antelope/dev.json`.

Stop both processes before you finish.

Prefer the e2e kit when a journey already reaches the page you need: it boots the playground, its own MongoDB and the dashboard for you, on ports the OS picks. `pnpm e2e e2e/<spec>.spec.ts --workers=1` runs one spec; `pnpm e2e --grep @smoke` the smoke journeys; `pnpm exec playwright test -c e2e/playwright.dev.config.ts` the journeys that need the development dashboard (`frontend: "dev"`). `DMS_E2E_PREBUILT=1` skips the `prepare` commands on a checkout an earlier run built. After a failure, open the evidence folder that the HTML report names in its `evidence` annotation: the screenshots, the ARIA snapshots and `checks.json`. The guide of the kit is `packages/dms/docs/09.shipping/03.end-to-end-tests.md`, and the comments of `packages/dms/e2e/types.mjs` describe each option.

### Drive the browser

Use `agent-browser` in your own session, never the shared default one: Claude Code sets `AGENT_BROWSER_SESSION` for you; elsewhere pass `--session <a name unique to your thread>`. Load the `agent-browser` skill for its commands. Snapshot the page to read it, and screenshot to show it.

### Proof path

Save every screenshot and recording under `~/.t3/proof/<repo>/<pr>/` (for example `/home/debian/.t3/proof/dms/1800/after.png`), as an absolute path, and embed it in your reply with `![what it shows](/absolute/path)`. Never put images or video in the PR body, a comment or a branch.

## Lanes

| You changed | Reference |
| --- | --- |
| A `.ts`, `.mjs`, `.js`, `.vue` file, a type, a signature or an export | [static checks](references/static.md) |
| `packages/interface-dms/src`, `packages/dms/src`, an HTTP route | [backend](references/backend.md) |
| A Vue component, composable or page (its tests) | [Vue layer](references/frontend-vue.md) |
| Anything a user sees in the dashboard or the mockup viewer | [browser UI](references/ui.md) |
| A file a `formal-*` skill's coverage record lists | [formal](references/formal.md) |
| `checks/*.mjs`, `.github/workflows/*.yml`, docs, a lint directive | [CI config and docs](references/ci-and-docs.md) |

Never run a package's `test`, `test:unit`, `test:integration` or `test:builder` script, or the root `test`, `checks` or `e2e` script: each runs a whole suite.

## Left to CI

Do not run these locally. Read their result on your pull request (`ci.yml`, plan from `checks/affected-packages.mjs`):

- `ci / checks`: the shared ci-node.yml (`pnpm run checks`, lint, typecheck, knip, size, docs, the `extra-commands` checks of the caller).
- `backend`: the unit suite, the integration shards and the builder shards, Windows on the nightly tier.
- Windows runs only in the nightly, never on a pull request or in the merge queue: it is slow, it costs more, and two of the four known flaky tests are Windows-only. A Windows-only break merges green. The Gardener reads every nightly at 05:45 and files a task, so the break is seen the next morning. Do not add a Windows job to a pull request workflow.
- `frontend-test` and `frontend-verify`: the whole vitest suite in three shards, and `ajs dms verify-source` (the client, SSR and e-mail builds and vue-tsc).
- `e2e / e2e`, `e2e / kit`, `e2e / journeys`, `e2e / reference` and `e2e / e2e-report` (`e2e.yml`): the Playwright suite of `e2e/` in twelve shards, the kit's `run.test.mjs` and the command-line journeys of `e2e/integration/journeys.test.mjs` in a job each beside them, the pixel check of the Kora reference page (`pnpm run reference`, which needs Docker), and the merged report, the same jobs on pull requests and in the merge queue.
- `formal` and `formal-generated`: every formal check the plan selects, their full configurations on the nightly run.
- `docs-playground` and `dependents`: the playground image in the queue and nightly, and the dependent DMS modules' typecheck nightly.
- `verdict` and `ubuntu`: the aggregators that fail when any job above failed.

When one fails, run the row of the lane that reproduces it, fix it, and push.

## Done

Your change is checked when every lane its diff touches passed. Name each command and its result in your reply or pull request, and the checks you left to CI. A lane you could not run (no Java for a TLA+ check) says why.
