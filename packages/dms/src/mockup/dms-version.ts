import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const ManifestSchema = z.object({ version: z.string() });

/** The version of this DMS, as its package.json names it. */
export const DMS_VERSION = ManifestSchema.parse(
  JSON.parse(
    readFileSync(path.join(__dirname, "..", "..", "package.json"), "utf8"),
  ),
).version;
