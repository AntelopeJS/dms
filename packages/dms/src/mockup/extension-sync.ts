import { type BuilderReads, type Extension, extensionsOf } from "./built-sync";
import { type Json, type MockupName, specValueAt } from "./model";
import { parseSpecObject, readSpecText, withSpecLock } from "./source";

/** The extensions of the spec at `text`, none when it holds no pages. */
function extensionsIn(text: string | undefined): Extension[] {
  const spec = text === undefined ? undefined : parseSpecObject(text);
  const pages = spec === undefined ? undefined : specValueAt(spec, "/pages");
  return Array.isArray(pages) ? extensionsOf(pages) : [];
}

function sourceVersionAt(index: number, value: Json) {
  return { path: `/pages/${index}`, key: "sourceVersion", value };
}

/**
 * Records, on each extension of mockup `name` that records none, the version
 * its built page has now: the version it is in sync with from then on, so the
 * viewer offers Sync from build once the built page moves past it. An
 * extension whose built page the builder cannot read is left as it is.
 */
export async function recordSourceVersions(
  mockupsDir: string,
  name: MockupName,
  reads: BuilderReads,
): Promise<void> {
  const unrecorded = extensionsIn(await readSpecText(mockupsDir, name)).filter(
    (extension) => extension.sourceVersion === undefined,
  );
  if (unrecorded.length === 0) return;
  const versions = new Map(
    await Promise.all(
      [...new Set(unrecorded.map(({ target }) => target))].map(
        async (target) => [target, await reads.versionOfId(target)] as const,
      ),
    ),
  );
  await withSpecLock(mockupsDir, name, async (_write, _stamp, set) => {
    const text = await readSpecText(mockupsDir, name);
    const values = extensionsIn(text).flatMap((extension) => {
      const version = versions.get(extension.target);
      return extension.sourceVersion === undefined && version !== undefined
        ? [sourceVersionAt(extension.index, version)]
        : [];
    });
    if (text !== undefined && values.length > 0) await set(text, values);
  });
}

/** What syncing an extension answers. */
export type ExtensionSyncAnswer =
  | { ok: true; version: string }
  | { ok: false; error: "not_found" | "unreadable"; message: string };

/**
 * Brings the extension `pageId` of mockup `name` in sync with the page it
 * extends: records the version that page has now, on it and on every other
 * extension of the same page. The extension's blocks are drawn over the
 * built page each time the mockup is read, so the new built version is what
 * they sit on from then on; nothing of the extension is rewritten.
 */
export async function syncExtension(
  mockupsDir: string,
  name: MockupName,
  pageId: string,
  reads: BuilderReads,
): Promise<ExtensionSyncAnswer> {
  const extension = extensionsIn(await readSpecText(mockupsDir, name)).find(
    (candidate) => candidate.id === pageId,
  );
  if (!extension) {
    return {
      ok: false,
      error: "not_found",
      message: `the mockup ${name} has no page ${pageId} that extends a page`,
    };
  }
  const ref = await reads.refOf(extension.target);
  if (ref === undefined) {
    return {
      ok: false,
      error: "not_found",
      message: `the builder has no page ${extension.target}`,
    };
  }
  const version = await reads.version(ref);
  if (version === undefined) {
    return {
      ok: false,
      error: "unreadable",
      message: `the builder cannot read the page ${extension.target}`,
    };
  }
  await withSpecLock(mockupsDir, name, async (_write, _stamp, set) => {
    const text = await readSpecText(mockupsDir, name);
    const values = extensionsIn(text)
      .filter(({ target }) => target === extension.target)
      .map(({ index }) => sourceVersionAt(index, version));
    if (text !== undefined && values.length > 0) await set(text, values);
  });
  return { ok: true, version };
}
