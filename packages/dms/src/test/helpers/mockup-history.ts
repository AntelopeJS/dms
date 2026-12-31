import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import {
  historyDirectory,
  type JsonObject,
  jsonObjectSchema,
  legacyHistoryDirectory,
  type MockupName,
  parseMockupName,
} from "../../mockup";

export function nameOf(raw: string): MockupName {
  const name = parseMockupName(raw);
  if (!name) throw new Error(`${raw} is a valid mockup name`);
  return name;
}

export const DESK = nameOf("desk");

export function page(id: string, title: string, revenue = "Revenue") {
  return {
    id,
    title,
    tree: [{ type: "KpiCard", options: { title: revenue } }],
  };
}

export function specOf(...pages: Array<ReturnType<typeof page>>) {
  return { version: 1, pages };
}

export const START = Date.parse("2026-01-01T10:00:00.000Z");

/** A project folder per test, and the `mockups/` directory inside it. */
export function useProject(): () => string {
  let root = "";
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-mockup-history-"));
    await mkdir(join(root, "mockups", "desk"), { recursive: true });
  });
  afterEach(async () => {
    mock.timers.reset();
    await rm(root, { recursive: true, force: true });
  });
  return () => join(root, "mockups");
}

export function at(offsetMs: number): Date {
  return new Date(START + offsetMs);
}

/** The file of the version of `name` that shows the number `seq`, as it was given when made. */
export async function versionFile(
  mockups: string,
  name: MockupName,
  seq: number,
): Promise<string> {
  const folder = historyDirectory(mockups, name);
  for (const file of await readdir(folder)) {
    if (!/^\d+\.json$/.test(file)) continue;
    const path = join(folder, file);
    const stored = jsonObjectSchema.safeParse(
      JSON.parse(await readFile(path, "utf8")),
    );
    if (stored.success && stored.data.number === seq) return path;
  }
  throw new Error(`no file of ${folder} holds version ${seq}`);
}

/** Rewrites the file of version `seq` of `name` as `change` makes what it holds, as an older release or a hand edit left it. */
export async function rewriteVersion(
  mockups: string,
  name: MockupName,
  seq: number,
  change: (stored: JsonObject) => JsonObject,
): Promise<void> {
  const path = await versionFile(mockups, name, seq);
  const stored = jsonObjectSchema.parse(
    JSON.parse(await readFile(path, "utf8")),
  );
  await writeFile(path, JSON.stringify(change(stored)));
}

/** Writes `versions` as the history of `name` was kept before it moved into the mockup's folder: a full copy each, under `.antelope/mockup-history/<name>/<seq>.json`. */
export async function writeLegacyHistory(
  mockups: string,
  name: MockupName,
  versions: ReadonlyArray<JsonObject & { seq: number }>,
): Promise<void> {
  const folder = legacyHistoryDirectory(mockups, name);
  await mkdir(folder, { recursive: true });
  for (const version of versions) {
    await writeFile(
      join(folder, `${version.seq}.json`),
      JSON.stringify(version),
    );
  }
}
