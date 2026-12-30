import fs from "node:fs";
import { z } from "zod";

const DMS_MANIFEST = new URL("../../../dms/package.json", import.meta.url);
const RELEASE_IT = new URL("../../.release-it.json", import.meta.url);

const dmsManifestSchema = z.object({
  dependencies: z.object({
    "@antelopejs/interface-dms": z.string(),
  }),
});

const releaseItSchema = z.object({
  hooks: z.object({
    "after:bump": z.array(z.string()),
  }),
});

/** @returns {string} */
export function dmsInterfaceSpecifier() {
  const parsed = dmsManifestSchema.parse(
    JSON.parse(fs.readFileSync(DMS_MANIFEST, "utf8")),
  );
  return parsed.dependencies["@antelopejs/interface-dms"];
}

/** @returns {string[]} */
export function interfaceAfterBumpHooks() {
  const parsed = releaseItSchema.parse(
    JSON.parse(fs.readFileSync(RELEASE_IT, "utf8")),
  );
  return parsed.hooks["after:bump"];
}
