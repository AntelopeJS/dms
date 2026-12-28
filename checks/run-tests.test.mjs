import assert from "node:assert/strict";
import { test } from "node:test";
import { affectedPackages, PACKAGES } from "./affected-packages.mjs";
import { testCommands } from "./run-tests.mjs";

const VUE_TEST = "packages/dms/frontend-vue/tests/x.test.ts";
const PLAYGROUND = "pnpm --dir packages/dms/playground test";
const BUILD_INTERFACE = "pnpm --filter @antelopejs/interface-dms build";
const BUILD_DESIGN = "pnpm --filter @antelopejs/dms-design build";

await test("every package runs every step, the backend checks before the playground; a runner that drops a step or reorders the builds fails it", () => {
  const commands = testCommands(PACKAGES.map(({ name }) => name));
  assert.equal(commands[0], "pnpm --dir packages/dms check:backend");
  assert.ok(commands.indexOf(PLAYGROUND) > 0);
  assert.equal(commands.includes(BUILD_INTERFACE), false);
  assert.equal(commands.length, 11);
});

await test("a dms-design selection runs that package's tests; a runner without the step leaves the design compiler untested", () => {
  assert.ok(
    testCommands(["dms-design"]).includes(
      "pnpm --dir packages/dms-design test",
    ),
  );
});

await test("a dms-eslint-plugin selection runs that package's tests; a runner without the step leaves the lint rules untested", () => {
  assert.ok(
    testCommands(["dms-eslint-plugin"]).includes(
      "pnpm --dir packages/dms-eslint-plugin test",
    ),
  );
});

await test("a playground-only selection builds interface-dms before the playground test; a runner that relies on check:backend for it fails it", () => {
  const commands = testCommands(["playground", "e2e", "agents"]);
  assert.deepEqual(commands.slice(0, 2), [BUILD_INTERFACE, PLAYGROUND]);
  assert.equal(
    commands.some((command) => command.includes("check:backend")),
    false,
  );
});

await test("a Vue layer selection scans its tests for a freed port; a runner that leaves the scan to the backend job lets a Vue pull request skip it", () => {
  assert.ok(
    testCommands(affectedPackages([VUE_TEST])).includes(
      "node --test packages/dms/scripts/kernel-port-handoff.test.mjs",
    ),
  );
});

await test("an e2e selection builds dms-design before it lists the journeys; a runner that lists them unbuilt fails on a journey that imports the design compiler", () => {
  const commands = testCommands(["e2e"]);
  const build = commands.indexOf(BUILD_DESIGN);
  assert.ok(build >= 0);
  assert.ok(
    build <
      commands.findIndex((command) =>
        command.includes("e2e/journey-list.test.mjs"),
      ),
  );
});

await test("an empty selection still runs the checks folder's own tests; a runner that runs nothing passes a broken selection script", () => {
  assert.deepEqual(testCommands([]), [
    "node --test checks/unreleased-interfaces.test.mjs checks/affected-packages.test.mjs checks/ci-gate.test.mjs checks/run-tests.test.mjs checks/oxlint-plugin.test.mjs checks/readme-banner.test.mjs checks/packed-files.test.mjs checks/single-tailwind-variants.test.mjs",
  ]);
});
