import { spawnSync } from "node:child_process";
import { expect } from "chai";

const OPTIONAL = "@antelopejs/interface-redis";
const BROKER = require.resolve("../../../realtime/redis-broker");

/** Runs in a fresh process, whose resolver refuses the optional package as an install that skipped it would. */
const LOADER = `
const { registerHooks } = require("node:module");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === process.argv[2] || specifier.startsWith(process.argv[2] + "/"))
      throw Object.assign(new Error("Cannot find module '" + specifier + "'"), { code: "MODULE_NOT_FOUND" });
    return nextResolve(specifier, context);
  },
});
require(process.argv[1]);
`;

describe("[unit] RedisBroker without the optional redis interface", () => {
  it("loads while the package is absent; a static value import throws while the module loads", () => {
    const result = spawnSync(
      process.execPath,
      ["-e", LOADER, BROKER, OPTIONAL],
      { encoding: "utf8" },
    );
    expect(result.stderr).to.equal("");
    expect(result.status).to.equal(0);
  });
});
