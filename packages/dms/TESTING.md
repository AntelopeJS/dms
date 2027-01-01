# Backend testing

Backend tests run through the AntelopeJS test runner (`ajs module test`). The runner boots the DMS module with real dependency modules (mongodb, auth-jwt, data-api, api, file-storage-local, and nodemailer) against an **in-memory MongoDB replica set** (`mongodb-memory-server-core`). The tests use Mocha and Chai.

## Layout

```
src/test/
  antelope.test.ts        # harness: boots modules, in-memory mongo, setup and cleanup
  helpers/
    db.ts                 # resetDatabase(): clears app collections between tests
    http.ts               # axios client against the test API server
    auth.ts               # registerUser and loginUser helpers
    fixtures.ts           # seeds invites, users, and settings through in-process models
  unit/                   # pure-logic tests (no HTTP, no cross-process state)
  integration/            # HTTP tests against the booted API
    setup.test.ts         # root before() hook: waits for the runtime to be ready
```

## Running

Run every command below from `packages/dms`.

```bash
pnpm test               # build + run every test under src/test
pnpm test:unit          # build + run src/test/unit/** except the builder specs
pnpm test:integration   # build + run only src/test/integration/**
pnpm test:builder       # build + run only src/test/unit/builder/**
```

`test:unit`, `test:integration` and `test:builder` run through `scripts/test-shards.mjs`. It splits the suite's files into up to four shards of equal seconds, from `scripts/test-weights.json`, and runs them at the same time. Each shard is one `ajs module test` with its own API, MongoDB and storage folder. A machine runs one shard per 2 CPUs and 3 GB of memory, where memory is the lowest of the machine's and of the cgroup limits on the process and on the groups above it: 4 shards on a 16 GB orb, 2 on an 8 GB one. The integration specs named `mcp-*` or `builder.*` share a shard, because they may read the MCP bridge file that a DMS writes at one path of the package. Any other spec that writes in the project folder does it in a folder of its own, as `useWorkspace()` and the builder's `harness.ts` do. The output of a shard is printed in one piece when it ends, under a line with its number, its exit code and its time.

To run files in one process, such as to rerun a failed test, name them: `DMS_TEST_DIR=dist/test/integration pnpm exec ajs module test . --timeout 30000 -f dist/test/integration/setup.test.js -f <file>`. `DMS_TEST_DIR` is the folder the runner scans when no file is named (`test.folder` in `antelope.test.ts`).

CI splits each backend suite over the jobs `BACKEND_SHARDS` counts (`checks/affected-packages.mjs`): the unit specs, the integration specs and the builder specs. Each job runs the files that `scripts/test-files.mjs` assigns it by the seconds per file in `scripts/test-weights.json`, and still boots the full harness. The script hands them to the runner of `ajs module test` in its own process, since a unit shard names about 500 files, more than a command line holds on Windows. Every integration job also runs `integration/setup.test.js`, and the first unit job runs `test:scripts`, the checks and script tests that `test:unit` starts with. With `DMS_TEST_DURATIONS` set to a path, `src/test/helpers/file-durations.ts` writes the seconds each file took to that path, and CI uploads the file as the artifact `backend-durations-<n>`. After a few runs, `node scripts/refresh-test-weights.mjs backend <run-id>...` rewrites the weights from their artifacts.

The Playwright suite of the root `e2e/` folder shards the same way. The reporter `e2e/weighted-shards.mjs` of the e2e kit in this package, which `e2eConfig()` adds, cuts the suite into contiguous runs of equal seconds per test, read from the root `e2e/test-weights.json`. Playwright's own `--shard` cuts runs of equal count instead. CI uploads the seconds of each queue and nightly shard as `e2e-durations-<n>`, and `node scripts/refresh-test-weights.mjs e2e <run-id>...` rewrites those weights.

The readiness gate lives in `integration/setup.test.ts`, because only the HTTP tests race startup. The unit tests are pure logic and do not touch the runtime. The `[unit]` and `[integration]` tags in the `describe` titles are for readability.

Each of these scripts builds the module. The shards then use that build, while `pnpm test` and an `ajs module test` you run yourself compile it again, incrementally, when the harness loads it (`pnpm compile`). So `pnpm exec ajs module test . -f <file>` needs no build before it, except for `unit/package-contents.test.js`, which reads the `dist/e2e` types that only `pnpm build` writes. With `DMS_PREBUILT=1` set, both skip that work and use the `dist` that is already there, as `pnpm typecheck` does for the interface build. CI builds once per job and sets it. Leave it unset locally, or the tests run stale code.

The first run downloads the MongoDB binary (`MONGO_BINARY_VERSION` in `antelope.test.ts`). Later runs reuse it.

## Never re-register a schema the module owns

A test that needs a model calls `GetModel(...)`. `start()` has already registered `CORE_SCHEMA_NAME` and `TENANT_SCHEMA_NAME`, and the harness boots the module before Mocha runs.

A second `RegisterSchema` call on either schema constructs a second `Schema`, and every `Schema` provisions its collections again. The adapter replays `createCollection`, `collMod`, and `createIndex` over collections that the first pass is still building. MongoDB rejects the overlap ("an index build is currently running for collection ..."), and the adapter keeps the failure until teardown. Its `destroy()` then throws it, and the whole run exits non-zero with every test green.

Use `RegisterSchema` for a schema that the test itself defines, as the table-view suites do, never for one that the DMS provisions.

## Where the tests sit

- **Unit:** one folder or file per area, such as `builder/`, `mcp/`, `mockup/`, `pages/`, `realtime/`, `validation/`, `utils/`, `attachments/`, the OAuth flow, and upload tokens.
- **Integration:** HTTP flows against the booted API, such as auth, invitations, notifications, tenancy, table views, onboarding, the MCP routes, and attachments with real MongoDB and local storage.
- **Frontend:** the Vue layer has its own suite. Run `pnpm --dir frontend-vue test`.

The attachment integration host registers its controllers before the API starts and uses HTTP or raw MongoDB fixtures. It does not depend on test-side model registries.

The API listens on a port that the OS assigns, so a process that already holds a fixed port cannot capture the suite. The `api-endpoint` test host reads `${@api.API_LOCAL_BASE_URL}` and publishes it as `TEST_API_BASE_URL`. The HTTP helpers read it on every request.

### Storage-provider development

The harness uses the published API and MongoDB providers. To test changes in the local storage provider, set the optional `DMS_TEST_STORAGE_PATH` variable to a checkout of `file-storage-local`:

```bash
DMS_TEST_STORAGE_PATH=/path/to/file-storage-local \
DMS_TEST_DIR=dist/test/integration/files \
pnpm exec ajs module test .
```

Build the DMS first with `pnpm build`. Leave out `DMS_TEST_STORAGE_PATH` to use the published local provider, and leave out `DMS_TEST_DIR` to run the full suite. The package manager configuration must provide the registry credentials. Never put credentials in source or in test output. Read the runner output for failed assertions, and do not rely on its exit status alone.

The provider checkout must implement `UploadRequest.visibility` and the provider-owned `internal.promoteFile` replay of the `@antelopejs/interface-file-storage` version that the DMS depends on. No local API or MongoDB checkout is needed.

## Seed over HTTP, not through test-side models

Under `ajs module test`, the test code that Mocha loads and the module code that the runtime loads can resolve **different copies of `@antelopejs/interface-database`**. A row seeded in-process with `GetModel(...)` reaches the shared in-memory MongoDB, but the `Schema` or `CROSS_INSTANCE` view of a route may not return it. A signup route once answered `error.invalid_token` for an invite that was in the database. The auth suites that depended on that seeding were always skipped and are gone. HTTP tests cover login, refresh, sessions, and signup: `login-throttle`, `session-revocation`, `two-factor-*`, `password-reset`, and `auth-key-rotation`.

Drive state through the real endpoints:

1. Bootstrap the first owner with `POST /onboarding/register`, and send the `setupToken` that `SetupTokenModel.ensure(...)` stored.
2. Create and consume invites over HTTP.

`resetDatabase` cleans the shared MongoDB through a raw client, which works whichever copy a test resolves.

The runner calls `manager.startAll()` without awaiting it, so tests could begin before the schemas and the API are ready. `integration/setup.test.ts` adds a readiness gate that closes that race.

## Check realtime connections across tabs

`realtime:tabs-check` signs in and opens several tabs in one browser profile. It counts the long-lived streams to the dashboard's origin, then times a request from each tab. An HTTP/1.1 browser opens at most six connections per host, and streams that hold all of them leave ordinary requests waiting.

```bash
pnpm --dir packages/dms realtime:tabs-check --email <email> --password <password> [--base-url <url>] [--tabs <n>] [--path </page>] [--channel <chrome|msedge>] [--max-streams <n>] [--timeout <ms>] [--legacy-streams <n>]
```

| Flag | Meaning | Default |
| --- | --- | --- |
| `--email` | Sign-in email | `DMS_CHECK_EMAIL`. Required if unset |
| `--password` | Sign-in password | `DMS_CHECK_PASSWORD`. Required if unset |
| `--base-url` | DMS frontend URL | `http://localhost:3001` |
| `--tabs` | Tabs in the shared profile | `8` |
| `--path` | Page to open in each tab | `/` |
| `--channel` | Browser channel | `chrome` |
| `--max-streams` | Maximum shared long-lived streams | `2`, for realtime and the development reload stream |
| `--timeout` | Per-tab request deadline in milliseconds | `5000` |
| `--legacy-streams` | Extra connection streams per tab, to show the check failing | `0` |
