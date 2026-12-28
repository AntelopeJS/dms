# Backend

No service to start. The backend harness (`packages/dms/src/test/antelope.test.ts`) boots its own in-memory MongoDB replica set on ports the OS picks and downloads the MongoDB binary on its first run. `packages/dms/TESTING.md` holds the layout.

| You changed | Run |
| --- | --- |
| Behaviour under `packages/interface-dms/src` | `pnpm --dir packages/interface-dms build`, then `node --test --test-concurrency=4 packages/interface-dms/tests/<file>.test.mjs` |
| Backend behaviour under `packages/dms/src` (a unit test) | `cd packages/dms && pnpm exec ajs module test . --timeout 30000 -f dist/test/unit/<path>.test.js` |
| An HTTP route or anything an integration test covers | `cd packages/dms && pnpm exec ajs module test . --timeout 30000 -f dist/test/integration/setup.test.js -f dist/test/integration/<path>.test.js` (`setup.test.js` holds the readiness hook) |

The harness compiles your edits before it runs the tests, a new test file included, so do not build first. Only `unit/package-contents.test.js` needs `pnpm --dir packages/dms build` once per checkout.

Leave `DMS_PREBUILT` unset. To see the route working in a real app instead of a test, boot the playground with the launch recipe.
