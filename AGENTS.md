# dms

## Layout

A pnpm workspace of published packages. The root holds the tool configs and the CI workflows, plus three folders: `checks/` for the root tests and the CI gate scripts, `e2e/` for the Playwright suite, and `docs/` for the scenes of the docs screenshots.

| Path                          | What it is                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `packages/dms`                | `@antelopejs/dms`, the runtime module: sources, playground, skills, docs       |
| `packages/dms/frontend-vue`   | The Vue layer. ESLint and Prettier own it, not oxlint and oxfmt               |
| `packages/interface-dms`      | `@antelopejs/interface-dms`, the public contracts every module imports         |
| `packages/interface-dms-builder` | `@antelopejs/interface-dms-builder`, the contract a module calls to edit a DMS project's pages, blocks, resources and queries |
| `packages/dms-design`         | `@antelopejs/dms-design`, the design system format and its compiler, which imports no other package of the workspace |
| `packages/dms-eslint-plugin`  | `@antelopejs/dms-eslint-plugin`, the design-system lint, which imports no other package of the workspace and has no runtime dependency |

Before you search the Studio's mockup viewer (`frontend-vue/layers/dms-ui/app/build/**/block-preview`) or `packages/dms-design`, read [STUDIO.md](STUDIO.md): it names the file that owns each part.

Run a package script from its own directory: `pnpm --dir packages/dms <script>`.

## Tests

The test step of `pnpm run checks` runs the backend invariant checks (`pnpm --dir packages/dms check:backend`, which builds `packages/dms` first) and the tests of `interface-dms`, `dms-design`, `dms-eslint-plugin` and the playground. The backend and Vue suites run in their own CI jobs, so run the one your change touches:

- `pnpm --dir packages/dms test:unit` and `test:integration`. They boot the module against an in-memory MongoDB. See `packages/dms/TESTING.md`.
- `pnpm --dir packages/dms/frontend-vue test` and `typecheck`.

`pnpm run reference` draws the seeded Kora mockup (`packages/dms/playground/mockups/kora`) under each design system of `DMS_REFERENCE_DESIGNS` (comma separated; `default` and the six presets of `packages/dms-design/presets` when unset), in light and dark, and compares its dashboard page pixel for pixel with `e2e/reference/baselines/`. A preset is copied into the run's `design-systems/` first and drawn only in the color modes it supports (`terminal` and `glass`: dark). Its browser runs in a Playwright container, so Docker must run. A change that moves the page on purpose rewrites the baselines with `pnpm run reference -- --update-snapshots`; look at the new images and commit them. CI runs it as `e2e / reference`.

Three benches measure a running DMS. You run them by hand; no CI job does. `node checks/page-perf.ts` opens every page the DMS declares and writes a table of Lighthouse desktop scores, bytes, server time, browser heap and long tasks. `node checks/process-perf.ts` samples the RAM and CPU of the DMS processes at idle, under load and after it. `node checks/dev-perf.ts` times how long `pnpm dev` takes to start and to reload a one-line change, for one or more checkouts. Each prints its arguments when called without any. Compare only runs made on the same machine.

`pnpm run knip` reports unused files, exports, types and dependencies in every package, the Vue layer and the playground, and `pnpm run checks` fails on any. The Vue layer's public surface is every file of a layer's `app/` outside `build/`, so Knip checks only what sits behind it. An export a module can import stays even when nothing here uses it. A file reached only by path, or an export only a decorator or the runtime reaches, gets an entry or an ignore in that package's `knip.config.ts` with its reason.

## The interface package

### Public and internal

Every built file is importable through the `./*` export. Moving or renaming a public file under `packages/interface-dms/src` is a breaking change. List it in the release notes.

An export is public when a module or the playground imports it, the docs or the skills show it, or a public signature names it. Everything else is internal:

- Put internals in an `internal/` folder next to the public code of their domain (`page/internal/`, `src/internal/`), and tag each one `/** @internal */`.
- A public file or barrel never re-exports from `internal/`. A barrel that needs an internal file's side effect imports it bare.
- Interface proxies (`InterfaceFunction`, `RegisteringProxy`) stay declared at their subpath, because `ImplementInterface` binds only the proxies that subpath exports.
- An internal symbol that a module already imports stays at its old path and name, tagged, until a breaking release.

Do not turn on `stripInternal`. The runtime compiles against the same declarations and implements much of what is internal.

### Experimental items

An item tagged `@experimental` in its TSDoc, a declaration or a member, may change in any minor release. Tag every option, type, view type, event key and helper of a feature that has not settled. `packages/interface-dms/tests/experimental-items.txt` lists them, sorted, one per line as `Declaration` or `Declaration.member`. The interface tests fail when the tags and the list differ, so add or remove a tag and its line together.

### One copy per deployment

The interface package holds the registries (pages, hooks, permissions, blocks, data types, slots). Every module must resolve the same installed copy, or it registers into empty registries. Keep its dependency ranges wide enough to deduplicate, and never vendor it. `packages/dms` is the exception: it implements the interface, so it caps the range below the next minor.

The runtime receives a per-context view of interface values, not the values:

- Reference equality does not survive. Compare registrations on a field (see `stampPageRegistration`), and resolve a view through `RegistrationIdentity` before you use it as a key.
- `isDeepStrictEqual` refuses two views. Compare plain data.
- A call into the interface after the module context is gone throws `ERR_MODULE_CONTEXT_INVALIDATED`. Cancel timers and queued work on shutdown.

### Where code goes

- Inside a package, import by relative path. Across packages, import by public specifier (`@antelopejs/interface-dms/<subpath>`).
- Anything that writes to the database, touches the filesystem or sends mail stays in `packages/dms`. Expose it to modules as an `InterfaceFunction` the runtime implements. This keeps the interface free of the runtime's npm dependencies.
- In index files, use `export * from "./module"`.

## TypeScript

Each package extends the root `tsconfig.json`. It pairs `module: commonjs` with `moduleResolution: bundler`, which needs TypeScript 6 or later. Keep both:

- `bundler` is what oxlint's type-aware rules accept, and it needs no file extension on relative imports.
- `commonjs` compiles `await import()` to `require()`, which the runtime's directory-based interface loading needs.

Consumers must compile with `moduleResolution` set to `bundler`, `node16` or `nodenext`, because the packages publish their subpaths through `exports` only.

`packages/interface-dms/tsconfig.docs.json` maps `@antelopejs/interface-dms/*` onto `src`, so the check of the code blocks in the docs needs no build.

## Design values

A change to a colour, a font, a radius, a spacing or a shadow goes through `design/` or the `design_*` tools, with or without a mockup. Never make it through classes, `app.config.ts` or a stylesheet.

`@antelopejs/dms-eslint-plugin` lints the Vue layer and the playground: classes, `style` and `:style`, `<style>` blocks, `.css` files and script strings. When it reports a case, write the step, token, variable or atom its message names. A value with no token gets one in `packages/dms-design/dms-default/`, and a control with no atom gets a DMS atom that marks its raw element with a static `data-dms-atom` registered in the plugin's `ATOM_CONTROLS`. Never write a lint directive for a case, and never add an `eslint-suppressions.json`: `pnpm run lint` runs `dms-no-suppressions` first, which fails on one anywhere in the repository, and the commit hook runs `dms-design-lint --staged`, which fails on a case on any line you add or edit. After a change to the DMS default's variables, run `pnpm --dir packages/dms/frontend-vue run design-variables`, or the layer's lint reports the drift.

<!-- antelopejs-guardrails:start -->
<!-- Managed by @antelopejs/tooling-configs. `antelopejs-sync` rewrites everything between these markers; write repository-specific guidance outside them. -->

## Guardrails

CI runs `pnpm run checks` in full on every pull request and reports what failed. The commit hook formats and lints the staged files. Locally, check only what you touched, one test file and not the suite, as the [`verify-dms`](.agents/skills/verify-dms/SKILL.md) skill says.

### Comments

Say it in code: a constraint in a type, a lint rule or a test, a public item's contract in TSDoc. Other comments are lint directives naming their rules, `@ts-expect-error <reason>`, `SAFETY: <reason>` above a type assertion, and license or tool directives. A reason states what the code does now.

### Tests

Each test names the wrong implementation it fails on, or is deleted. Drive behaviour through the public interface. An invariant over many files is a lint rule.

### Review

No tool checks these:

- A type guard checks the nested elements and values it claims.
- A no-upward import rule rejects same-tier peers; probe it with an import.
- A finding only an evasion or a patched internal can trigger goes under Attention and never blocks.

### Public surface

Never remove a public option, export, prop, route or feature that works because none of our repos uses it. Only a true duplicate or something with no effect may go, at a breaking version with an upgrade note.

### Suppressions

`guardrails.suppressions.json` caps lint directives, `@ts-expect-error`, `SAFETY:` comments and rules a lint config turns off. Over a cap, fix the code or remove another suppression of that kind; only the operator raises a number. After removing suppressions, run `pnpm run suppressions:update` and commit the file.

### Budgets

`guardrails.budgets.json` holds performance budgets, every number a ceiling the tests read. Bring a measurement back under its budget; a pull request that raises one fails `checks` unless a commit message or the pull request body has a `Budget-Raise: <reason>` line. A `perf` pull request adds or lowers a number, a count sooner than milliseconds, or its body has a `Budget: none, <reason>` line.

<!-- antelopejs-guardrails:end -->
