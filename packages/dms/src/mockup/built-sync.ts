import { z } from "zod";
import {
  BuilderReads,
  builtRelationOf,
  type PageReader,
} from "./built-relation";
import {
  editPageAsMockup,
  type EditAsMockupOptions,
  type LivePages,
  mockupUrl,
} from "./live-page";
import {
  isJsonObject,
  type Json,
  type JsonObject,
  type MockupBuiltLink,
  type MockupIssue,
  type MockupName,
  specSchema,
} from "./model";
import { readSpecSource, withSpecLock } from "./source";
import { BACKEND_PHRASES } from "./summary-phrases";

/** A spec page, as written, that extends a built page and records no version of it. */
const unrecordedExtensionSchema = z.object({
  extends: z.string(),
  sourceVersion: z.undefined().optional(),
});

/** What syncing a mockup page from its built page answers: where to open the page, or why nothing was written. */
export type BuiltSyncAnswer =
  | { ok: true; url: string }
  | {
      ok: false;
      error: "not_found" | "unreadable" | "conflict" | "invalid";
      message: string;
      /** The issues that refused the write, each at its JSON pointer. */
      errors: Pick<MockupIssue, "path" | "message">[];
    };

type Failure = Extract<BuiltSyncAnswer, { ok: false }>;

function failure(
  error: Failure["error"],
  message: string,
  errors: Failure["errors"] = [],
): Failure {
  return {
    ok: false,
    error,
    message,
    errors: errors.map(({ path, message: text }) => ({ path, message: text })),
  };
}

/** `spec` as JSON, with each page that extends `target` emptied of its blocks and in sync with `version`. */
function withExtensionEmptied(
  spec: JsonObject,
  target: string,
  version: string,
): JsonObject {
  const pages = Array.isArray(spec.pages) ? spec.pages : [];
  return {
    ...spec,
    pages: pages.map((page) =>
      isJsonObject(page) && page.extends === target
        ? { ...page, tree: [], sourceVersion: version }
        : page,
    ),
  };
}

/**
 * Overwrites page `pageId` of mockup `name` with its built page, as its
 * relation ({@link builtRelationOf}) says: a copy is converted again over
 * itself, and the pages that extend a built page lose their blocks and take
 * its version now, so the page draws as built. Nothing is merged: the
 * relation's `localBlocks` are what is lost. Refused for a page related to no
 * built page, one whose built page cannot be read (`pages` is undefined while
 * the builder is off), and, as `refusals` says, one holding a block another
 * viewer holds.
 */
export async function syncFromBuild(
  mockupsDir: string,
  name: MockupName,
  pageId: string,
  pages: LivePages | undefined,
  refusals?: EditAsMockupOptions["refusals"],
): Promise<BuiltSyncAnswer> {
  const source = await readSpecSource(mockupsDir, name);
  if (!source) return failure("not_found", `the mockup ${name} does not exist`);
  const spec = specSchema.safeParse(source.spec);
  if (!spec.success) {
    return failure(
      "invalid",
      "spec.json has issues: fix them before syncing a page from the build",
    );
  }
  const reads = pages && new BuilderReads(pages, mockupsDir);
  const relation = await builtRelationOf(name, spec.data, pageId, reads);
  if (relation.kind === "none") {
    return failure(
      "not_found",
      `the page ${pageId} of the mockup ${name} copies or extends no built page`,
    );
  }
  if (relation.unreadable || !pages || relation.ref === undefined) {
    return failure(
      relation.unreadable?.reason === "not_found" ? "not_found" : "unreadable",
      relation.unreadable?.message ?? "the built page cannot be read",
    );
  }
  if (relation.kind === "copy") {
    const answer = await editPageAsMockup(
      mockupsDir,
      { pageRef: relation.ref },
      {
        mockup: name,
        page: pageId,
        replace: true,
        digest: source.digest,
        refusals,
      },
      pages,
    );
    return answer.ok
      ? { ok: true, url: answer.url }
      : failure(answer.error, answer.message, answer.errors);
  }
  const target = spec.data.pages.find((page) => page.id === pageId)?.extends;
  if (target === undefined || relation.current === undefined) {
    return failure("not_found", `the page ${pageId} extends no built page`);
  }
  return emptyExtension(mockupsDir, name, source.digest, {
    pageId,
    target,
    relation: { ...relation, current: relation.current },
    refusals,
  });
}

async function emptyExtension(
  mockupsDir: string,
  name: MockupName,
  digest: string,
  sync: {
    pageId: string;
    target: string;
    relation: MockupBuiltLink & { current: string };
    refusals: EditAsMockupOptions["refusals"];
  },
): Promise<BuiltSyncAnswer> {
  return withSpecLock(mockupsDir, name, async (write) => {
    const current = await readSpecSource(mockupsDir, name);
    if (!current?.spec || current.digest !== digest) {
      return failure("conflict", "spec.json changed since it was read");
    }
    const next = withExtensionEmptied(
      current.spec,
      sync.target,
      sync.relation.current,
    );
    const held = sync.refusals?.(name, current.spec, next) ?? [];
    if (held.length > 0) {
      return failure(
        "conflict",
        "another viewer is editing a block this sync removes",
        held,
      );
    }
    const written = await write(next, {
      by: "you",
      ...BACKEND_PHRASES.synced(sync.pageId),
    });
    return written.ok
      ? { ok: true, url: mockupUrl(name, sync.pageId) }
      : failure("invalid", "the synced spec has issues", written.errors);
  });
}

/**
 * `spec` with the version its built page has now recorded on each page that
 * extends one and records none, as `sourceVersion`: the version the
 * extension is written against, which tells the viewer once the built page
 * moves past it. Every API write of a spec calls it; a page whose built page
 * the builder cannot read, or any page without `reader`, is left as written.
 */
export async function withExtensionBaselines(
  spec: Json,
  reader: PageReader | undefined,
): Promise<Json> {
  if (!reader || !isJsonObject(spec) || !Array.isArray(spec.pages)) {
    return spec;
  }
  const unrecorded = spec.pages.map((page) => {
    const read = unrecordedExtensionSchema.safeParse(page);
    return read.success && isJsonObject(page)
      ? { page, target: read.data.extends }
      : undefined;
  });
  const targets = new Set(unrecorded.flatMap((entry) => entry?.target ?? []));
  if (targets.size === 0) return spec;
  const reads = new BuilderReads(reader);
  const versions = new Map<string, string>();
  for (const target of targets) {
    const found = await reads.refOf(target);
    const read =
      found.ok && found.ref !== undefined
        ? await reads.structure(found.ref)
        : undefined;
    if (read?.ok) versions.set(target, read.structure.version);
  }
  return {
    ...spec,
    pages: spec.pages.map((page, index) => {
      const entry = unrecorded[index];
      const version = entry && versions.get(entry.target);
      return entry && version !== undefined
        ? { ...entry.page, sourceVersion: version }
        : page;
    }),
  };
}
