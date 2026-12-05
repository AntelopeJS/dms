import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  EPHEMERAL_RANGE_FILE,
  ephemeralRange,
} from "./helpers/ephemeral-range.mjs";
import { restartablePort } from "./processes.mjs";
import { reservedPorts } from "./reserved-ports.mjs";
import { assertFrontendBound } from "./frontend-bound.mjs";

const LAST_PORT = 65535;
const DRAWS = 64;
const FIRST_UNPRIVILEGED_PORT = 1024;
const IRC_PORT = 6668;
const X11_PORT = 6000;
const GOOD_PORT = 20_001;

await test("a restartable port is never one of the reserved ports", async () => {
  const reserved = [];
  for (let port = 1; port <= LAST_PORT; port += 2) reserved.push(port);
  for (let draw = 0; draw < DRAWS; draw += 1) {
    assert.equal(
      (await restartablePort(
        reservedPorts({ processes: reserved.map((port) => ({ port })) }),
      )) % 2,
      0,
    );
  }
  await assert.rejects(
    restartablePort(
      reservedPorts({
        processes: Array.from({ length: LAST_PORT }, (_, i) => ({
          port: i + 1,
        })),
      }),
    ),
  );
});

await test("the reserved ports of a run are its three ports and its recorded processes' ports", () => {
  assert.deepEqual(
    reservedPorts({
      apiPort: 1,
      webPort: 2,
      smtpPort: 3,
      processes: [{ port: 4 }, {}],
    }),
    [1, 2, 3, 4],
  );
  assert.deepEqual(reservedPorts({ mongo: "m" }), []);
});

await test("a dashboard whose log says its port is in use fails the run start", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "dms-e2e-frontend-bound-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const bound = join(folder, "bound.log");
  const taken = join(folder, "taken.log");
  writeFileSync(bound, "Listening on http://127.0.0.1:26481\n");
  writeFileSync(taken, "ERROR Port 26481 is already in use\n");
  assertFrontendBound({ log: bound });
  assert.throws(
    () => assertFrontendBound({ log: taken }),
    /Port 26481 is already in use/,
  );
});

await test(
  "a restartable port is one fetch reaches; a version that hands out 6668 or 6000 leaves every readiness probe of a backend on it failing with bad port",
  {
    skip:
      (!existsSync(EPHEMERAL_RANGE_FILE) ||
        ephemeralRange().low <= GOOD_PORT) &&
      "the draws below name ports under the kernel's ephemeral range, read from /proc",
  },
  async (t) => {
    const draws = [IRC_PORT, X11_PORT, GOOD_PORT].map(
      (port) => port - FIRST_UNPRIVILEGED_PORT,
    );
    const port = await restartablePort(
      reservedPorts({}),
      () => draws.shift() ?? 0,
    );
    const server = createServer((_, response) => response.end("ok"));
    await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
    t.after(() => server.close());
    const response = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(await response.text(), "ok", `fetch reaches ${port}`);
  },
);
