import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { SPEC_FILE } from "./files";
import type { JsonObject } from "./model";
import { jsonObjectSchema } from "./model";

/** The shipped example mockup, under the package's `data/`. */
const EXAMPLE_SPEC = join(
  __dirname,
  "..",
  "..",
  "data",
  "mockup-example",
  SPEC_FILE,
);

/** The spec of the example mockup the package ships, as written. */
export async function readExampleSpec(): Promise<JsonObject> {
  return jsonObjectSchema.parse(
    JSON.parse(await readFile(EXAMPLE_SPEC, "utf8")),
  );
}
