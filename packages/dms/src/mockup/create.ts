import { randomBytes } from "node:crypto";
import { link, mkdir, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type LivePages, BUILDER_PAGES } from "./live-page";
import { type ReferenceFile, writeReferences } from "./references";
import { seedOwnedPages } from "./seed-pages";
import { projectCompile, startHistory } from "./source";
import { mockupDirectory, parseFsError, SPEC_FILE } from "./files";
import type { MockupNamed } from "./manage";
import {
  type JsonObject,
  type MockupData,
  type MockupName,
  parseMockupName,
  slugOfText,
} from "./model";

const JSON_INDENT = 2;
const MAX_CREATE_ATTEMPTS = 100;
const MAX_STEM_LENGTH = 48;
const FALLBACK_STEM = "mockup";
const TEMPORARY_SUFFIX = ".tmp";
const EXISTING_DIRECTORY = "EEXIST";

/** What {@link createMockup} is asked for. */
export interface MockupCreation {
  /** The title of the new mockup, which its name is slugged from. */
  title: string;
  /** The external connection the app reads, written into the spec's `data`. */
  connection?: MockupData;
  /** The files saved under the new mockup's `references/` folder. */
  references?: readonly ReferenceFile[];
}

/** Why a create wrote nothing. */
export type CreateRefusal = { kind: "no_free_name" };

/** What a create answers: the name, and the file names saved under `references/`. */
export type CreateResult =
  | ({ kind: "done"; references: string[] } & MockupNamed)
  | CreateRefusal;

/** Today's blank spec: one empty Home page. */
function blankSpec(title: string): JsonObject {
  return {
    version: 1,
    title,
    pages: [{ id: "home", title: "Home", tree: [] }],
  };
}

/** `text` with its accents dropped, so `Équipe café` names `equipe-cafe`. */
function withoutAccents(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

/** `<stem>`, `<stem>-2`, `<stem>-3`… the slug of `title` adds a number to, the ones that are valid mockup names. */
function* candidateNames(title: string): Generator<MockupName> {
  const stem =
    slugOfText(withoutAccents(title).toLowerCase(), MAX_STEM_LENGTH) ||
    FALLBACK_STEM;
  for (let attempt = 1; attempt <= MAX_CREATE_ATTEMPTS; attempt++) {
    const name = parseMockupName(attempt === 1 ? stem : `${stem}-${attempt}`);
    if (name) yield name;
  }
}

/**
 * Creates the mockup `request.title` names: its name is the slug of the
 * title, or the first free `-2`, `-3`… of it. The spec is written in a
 * staging folder, then linked into a folder made exclusively: a reader never
 * sees half a spec, two creates of one name never share a folder, and a link
 * refuses a spec another mockup moved in meanwhile, by a rename or a copy
 * onto the empty folder, where a rename would replace it. It starts from the
 * blank spec over the pages the project owns, drawn as built (see
 * {@link seedOwnedPages}), before anything is written, with `data` when
 * `request.connection` is given, and with no history. The references are saved once the folder is
 * claimed; when one cannot be written, the folder is removed and the error
 * thrown.
 */
export async function createMockup(
  mockupsDir: string,
  request: MockupCreation,
  pages: LivePages = BUILDER_PAGES,
): Promise<CreateResult> {
  const [firstName] = candidateNames(request.title);
  const blank = blankSpec(request.title);
  const seeded = firstName
    ? await seedOwnedPages(
        blank,
        firstName,
        pages,
        await projectCompile(mockupsDir),
      )
    : blank;
  const spec = request.connection
    ? { ...seeded, data: { ...request.connection } }
    : seeded;
  await mkdir(mockupsDir, { recursive: true });
  const staging = join(
    mockupsDir,
    `.create-${randomBytes(6).toString("hex")}${TEMPORARY_SUFFIX}`,
  );
  const staged = join(staging, SPEC_FILE);
  try {
    await mkdir(staging);
    await writeFile(
      staged,
      `${JSON.stringify(spec, null, JSON_INDENT)}\n`,
      "utf8",
    );
    for (const name of candidateNames(request.title)) {
      const directory = mockupDirectory(mockupsDir, name);
      try {
        await mkdir(directory);
      } catch (error) {
        if (parseFsError(error).code === EXISTING_DIRECTORY) continue;
        throw error;
      }
      try {
        await link(staged, join(directory, SPEC_FILE));
      } catch (error) {
        if (parseFsError(error).code === EXISTING_DIRECTORY) continue;
        await rmdir(directory).catch(() => undefined);
        throw error;
      }
      await startHistory(mockupsDir, name);
      const references = request.references ?? [];
      try {
        await writeReferences(directory, references);
      } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
      }
      return {
        kind: "done",
        name,
        references: references.map((reference) => reference.name),
      };
    }
    return { kind: "no_free_name" };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
