import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { JsonValueSchema } from "../../../../mcp/json";

const REFERENCE = resolve(
  __dirname,
  "../../../../../skills/dms-external-database/REFERENCE.md",
);

const DriverStepSchema = z.strictObject({
  op: z.literal("AddModule"),
  id: z.string(),
  entry: z
    .object({
      source: z.record(z.string(), JsonValueSchema),
      disabledExports: z.array(z.string()),
    })
    .catchall(JsonValueSchema),
});

/** The AddModule step the skill shows for the module `id`, as written there. */
export function skillStep(id: string) {
  const blocks = readFileSync(REFERENCE, "utf8").matchAll(
    /```json\n(\{\n {2}"op": "AddModule",\n {2}"id": "([^"]+)",[\s\S]*?)\n```/g,
  );
  const block = [...blocks].find((match) => match[2] === id)?.[1];
  return DriverStepSchema.parse(JSON.parse(block ?? "null"));
}
