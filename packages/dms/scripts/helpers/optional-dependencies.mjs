import { fileURLToPath } from "node:url";
import { group, text, readJsonRecord } from "./json-record.mjs";

/**
 * The range `@antelopejs/dms` declares for an optional dependency.
 * @param {string} name
 * @returns {string}
 */
export function declaredOptionalRange(name) {
  const manifest = readJsonRecord(
    fileURLToPath(new URL("../../package.json", import.meta.url)),
  );
  return text(group(manifest, "optionalDependencies"), name);
}
