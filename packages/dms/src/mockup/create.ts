import { randomBytes } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readExampleSpec } from "./example";
import { mockupDirectory, parseFsError, SPEC_FILE } from "./files";
import type { MockupNamed } from "./manage";
import {
  type JsonObject,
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

/** The ids of the specs a new mockup can start from. */
export const MOCKUP_TEMPLATES = ["blank", "example"] as const;
export type MockupTemplate = (typeof MOCKUP_TEMPLATES)[number];

/** What {@link createMockup} is asked for. */
export interface MockupCreation {
  /** The title of the new mockup, which its name is slugged from. */
  title: string;
  template: MockupTemplate;
}

/** Why a create wrote nothing. */
export type CreateRefusal = { kind: "no_free_name" } | { kind: "no_template" };

/** What a create answers. */
export type CreateResult = ({ kind: "done" } & MockupNamed) | CreateRefusal;

/**
 * The spec each template starts a mockup from, given the title; undefined
 * when the installed package does not ship it.
 */
const TEMPLATES: Record<
  MockupTemplate,
  (title: string) => Promise<JsonObject | undefined>
> = {
  blank: (title) =>
    Promise.resolve({
      version: 1,
      title,
      pages: [{ id: "home", title: "Home", tree: [] }],
    }),
  example: async (title) => {
    const example = await readExampleSpec();
    return example && { ...example, title };
  },
};

/** `<stem>`, `<stem>-2`, `<stem>-3`… the slug of `title` adds a number to, the ones that are valid mockup names. */
function* candidateNames(title: string): Generator<MockupName> {
  const stem =
    slugOfText(title.toLowerCase(), MAX_STEM_LENGTH) || FALLBACK_STEM;
  for (let attempt = 1; attempt <= MAX_CREATE_ATTEMPTS; attempt++) {
    const name = parseMockupName(attempt === 1 ? stem : `${stem}-${attempt}`);
    if (name) yield name;
  }
}

/**
 * Creates the mockup `request.title` names from `request.template`: its name
 * is the slug of the title, or the first free `-2`, `-3`… of it. The spec is
 * written in a staging folder and renamed into a folder made exclusively, so
 * a reader never sees half a spec and two creates of one name never share a
 * folder.
 */
export async function createMockup(
  mockupsDir: string,
  request: MockupCreation,
): Promise<CreateResult> {
  const spec = await TEMPLATES[request.template](request.title);
  if (!spec) return { kind: "no_template" };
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
        await rename(staged, join(directory, SPEC_FILE));
      } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
      }
      return { kind: "done", name };
    }
    return { kind: "no_free_name" };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
