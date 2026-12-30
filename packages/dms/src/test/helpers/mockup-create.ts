import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { type JsonObject, jsonObjectSchema } from "../../mockup";
import type { ServedMockups } from "./mockup-routes";

export const SPEC = JSON.stringify({
  version: 1,
  title: "Desk",
  pages: [{ id: "home", title: "Home", tree: [] }],
});

export const createdSchema = z.object({
  name: z.string(),
  references: z.array(z.string()),
});

export async function resetMockups({ dir }: ServedMockups): Promise<void> {
  const root = join(dir, "mockups");
  await rm(root, { recursive: true, force: true });
  await mkdir(join(root, "desk"), { recursive: true });
  await writeFile(join(root, "desk", "spec.json"), SPEC);
}

export async function foldersOf({ dir }: ServedMockups): Promise<string[]> {
  return (await readdir(join(dir, "mockups"))).sort();
}

export async function specOf(
  { dir }: ServedMockups,
  name: string,
): Promise<JsonObject> {
  return jsonObjectSchema.parse(
    JSON.parse(await readFile(join(dir, "mockups", name, "spec.json"), "utf8")),
  );
}
