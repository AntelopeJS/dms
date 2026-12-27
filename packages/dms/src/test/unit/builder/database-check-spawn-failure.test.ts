import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { text } from "node:stream/consumers";
import { expect } from "chai";

const PROCESS_TIMEOUT_MS = 20_000;
const CHECK = path.join(
  __dirname,
  "../../../implementations/dms-builder/engine/database-check.js",
);

/** Checks a database in a process that has no file descriptor left, then prints the answer. */
const CHECK_WITHOUT_DESCRIPTORS = `
const fs = require("node:fs");
const { checkDatabase } = require(${JSON.stringify(CHECK)});
const held = [];
for (;;) {
  try {
    held.push(fs.openSync("/dev/null", "r"));
  } catch {
    break;
  }
}
checkDatabase("postgres", "postgres://reader:pw@127.0.0.1:1/erp").then((access) => {
  held.forEach((descriptor) => fs.closeSync(descriptor));
  setTimeout(() => console.log(JSON.stringify(access)), 100);
});
`;

describe("a database check whose probe process cannot start (fails on a check that lets the spawn error end the server, or signals a process that never started)", function () {
  this.timeout(PROCESS_TIMEOUT_MS);

  it("answers that the database is not checked, and this process keeps running", async function () {
    if (process.platform === "win32") this.skip();
    const checking = spawn(
      "sh",
      [
        "-c",
        'ulimit -n 64 && exec "$0" -e "$1"',
        process.execPath,
        CHECK_WITHOUT_DESCRIPTORS,
      ],
      { detached: true },
    );
    const [stdout, stderr, status] = await Promise.all([
      text(checking.stdout),
      text(checking.stderr),
      once(checking, "close").then(([code]: (number | null)[]) => code),
    ]);
    expect(status, stderr).to.equal(0);
    expect(JSON.parse(stdout)).to.deep.include({
      reachable: false,
      canRead: false,
      canWrite: false,
    });
    expect(stdout).to.include("EMFILE");
  });
});
