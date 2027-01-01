import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  type CompositionDefinitions,
  compositionsDirectory,
  type DefinitionRead,
  readDefinition,
  readDefinitionFile,
} from "../utils/named-compositions";
import { writeAtomically } from "./files";
import {
  type CompositionUses,
  listVersionsIn,
  type MockupAuthor,
  type MockupVersion,
  type MockupVersionSummary,
  readNewestVersionIn,
  readVersionIn,
  recordIn,
} from "./history";
import type { JsonObject } from "./model";
import { queued } from "../utils";
import { BACKEND_PHRASES, type DescribedSummary } from "./summary-phrases";

/**
 * Where the versions of the named composition `name` live:
 * `.antelope/composition-history/<name>` at the project root, beside the
 * mockups' history and out of the project's git tree.
 */
export function compositionHistoryDirectory(
  projectRoot: string,
  name: string,
): string {
  return join(projectRoot, ".antelope", "composition-history", name);
}

/**
 * Records `definition` as the newest version of the named composition
 * `name`, when it differs from the newest one, and answers the newest
 * version. Each change is a version of its own, never folded into the one
 * before: a mockup version names the definition's version it used, which
 * then keeps what it held.
 */
function keepDefinition(
  projectRoot: string,
  name: string,
  definition: JsonObject,
  by: MockupAuthor,
  restored?: DescribedSummary & Pick<MockupVersion, "parent">,
): Promise<MockupVersion | undefined> {
  const directory = compositionHistoryDirectory(projectRoot, name);
  return queued(directory, async () => {
    const newest = await readNewestVersionIn(directory);
    const described =
      restored ??
      (newest
        ? BACKEND_PHRASES.compositionChanged(name)
        : BACKEND_PHRASES.compositionCreated(name));
    const recorded = await recordIn(directory, definition, {
      by,
      sealed: true,
      ...described,
    });
    if (recorded && newest) {
      for (const listener of compositionListeners) listener(name);
    }
    return recorded ?? newest;
  });
}

const compositionListeners = new Set<(name: string) => void>();

/** Tells `listener` the name of each named composition whose change is kept from now on, until the function it answers is called. */
export function onCompositionChanged(
  listener: (name: string) => void,
): () => void {
  compositionListeners.add(listener);
  return () => compositionListeners.delete(listener);
}

/**
 * Records each named composition of `names` that reads in `definitions` as
 * the newest version of its history when it changed, and answers what a
 * mockup version that uses them keeps: each one's version and a copy.
 */
export async function keepDefinitions(
  projectRoot: string,
  names: readonly string[],
  definitions: CompositionDefinitions,
): Promise<CompositionUses> {
  const uses: CompositionUses = {};
  await Promise.all(
    names.map(async (name) => {
      const read = definitions.get(name);
      if (!read?.ok) return;
      const version = await keepDefinition(
        projectRoot,
        name,
        read.json,
        "disk",
      );
      if (version) uses[name] = { seq: version.seq, definition: read.json };
    }),
  );
  return uses;
}

/** The versions of the named composition `name` as a list shows them, newest first. */
export function listDefinitionVersions(
  projectRoot: string,
  name: string,
): Promise<MockupVersionSummary[]> {
  return listVersionsIn(compositionHistoryDirectory(projectRoot, name));
}

/** Version `seq` of the named composition `name`, or undefined when it has none with that number. */
export function readDefinitionVersion(
  projectRoot: string,
  name: string,
  seq: number,
): Promise<MockupVersion | undefined> {
  return readVersionIn(compositionHistoryDirectory(projectRoot, name), seq);
}

/**
 * The named compositions a version of a mockup draws with: the copies it
 * kept, and the project's definitions now for any it kept none of, as a
 * version recorded before it kept them.
 */
export function definitionsOfVersion(
  version: Pick<MockupVersion, "uses">,
  current: CompositionDefinitions,
): CompositionDefinitions {
  const kept = Object.entries(version.uses ?? {}).map(
    ([name, { definition }]): [string, DefinitionRead] => [
      name,
      readDefinition(definition),
    ],
  );
  return new Map([...current, ...kept]);
}

/**
 * Writes version `seq` of the named composition `name` back to
 * `design/components/<name>.json`, and records it as a version of its own:
 * undo and redo of a definition, apart from any mockup's history. Undefined
 * when the definition has no such version.
 */
export async function restoreDefinition(
  projectRoot: string,
  name: string,
  seq: number,
): Promise<MockupVersion | undefined> {
  const version = await readDefinitionVersion(projectRoot, name, seq);
  if (!version) return undefined;
  const current = await readDefinitionFile(projectRoot, name);
  if (current?.ok)
    await keepDefinition(projectRoot, name, current.json, "disk");
  const directory = compositionsDirectory(projectRoot);
  await mkdir(directory, { recursive: true });
  await writeAtomically(
    join(directory, `${name}.json`),
    `${JSON.stringify(version.spec, null, 2)}\n`,
  );
  return keepDefinition(projectRoot, name, version.spec, "you", {
    ...BACKEND_PHRASES.restored(seq),
    parent: seq,
  });
}
