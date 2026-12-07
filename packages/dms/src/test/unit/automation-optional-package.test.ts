import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { expect } from "chai";

const PROCESS_TIMEOUT_MS = 60_000;
const DIST_ENTRY = resolve(__dirname, "../../index.js");
const AUTOMATION_PACKAGE = "@antelopejs/interface-dms-automation";

const runProcess = promisify(execFile);

/** Makes the optional package unresolvable, then loads the built module. */
const LOAD_WITHOUT_AUTOMATION = `
const Module = require("node:module");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === ${JSON.stringify(AUTOMATION_PACKAGE)} || request.startsWith(${JSON.stringify(`${AUTOMATION_PACKAGE}/`)})) {
    const error = new Error("Cannot find module '" + request + "'");
    error.code = "MODULE_NOT_FOUND";
    throw error;
  }
  return resolveFilename.call(this, request, ...rest);
};
const loaded = require(${JSON.stringify(DIST_ENTRY)});
process.stdout.write(typeof loaded.construct);
`;

describe("[unit] module load without the optional automation package", () => {
  it("loads dist/index.js when @antelopejs/interface-dms-automation is unresolvable", async function () {
    this.timeout(PROCESS_TIMEOUT_MS);
    const { stdout } = await runProcess(process.execPath, [
      "-e",
      LOAD_WITHOUT_AUTOMATION,
    ]);

    expect(stdout).to.equal("function");
  });
});
