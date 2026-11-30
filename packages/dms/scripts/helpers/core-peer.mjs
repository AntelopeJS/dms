import { readFileSync } from "node:fs";
import { join } from "node:path";
import { minVersion, satisfies } from "semver";
import { z } from "zod";

const manifestPath = join(import.meta.dirname, "..", "..", "package.json");
const CORE = "@antelopejs/core";

const manifest = z.object({
  devDependencies: z.record(z.string(), z.string()),
  peerDependencies: z.record(z.string(), z.string()),
});

/**
 * Returns the problem with the `@antelopejs/core` peer range of a manifest, or null when the range covers the devDependency's line.
 * @param {unknown} raw the parsed package.json
 */
export function corePeerProblem(raw) {
  const { devDependencies, peerDependencies } = manifest.parse(raw);
  const dev = devDependencies[CORE];
  const peer = peerDependencies[CORE];
  const tested = dev ? minVersion(dev) : null;
  if (!dev || !peer || !tested) {
    return `dms declares no ${CORE} devDependency and peer`;
  }
  return satisfies(tested, peer)
    ? null
    : `peer ${peer} misses the tested ${CORE} ${dev}`;
}

/** Reads the dms manifest and checks its core peer. */
export function corePeerProblemOfDms() {
  return corePeerProblem(JSON.parse(readFileSync(manifestPath, "utf8")));
}
