# Vue layer tests

| You changed | Run |
| --- | --- |
| A Vue component, composable or page | `cd packages/dms/frontend-vue && pnpm exec vitest run tests/<file>.test.ts --maxWorkers=4` |

Lint the file with the `.vue` row of [static checks](static.md). When the change is visible, also run the [browser UI](ui.md) lane: a passing unit test does not show the page.
