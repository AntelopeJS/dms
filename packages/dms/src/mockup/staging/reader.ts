import { readdir } from "node:fs/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import { listAnnotations } from "../annotations";
import { isNothingThere, parseFsError } from "../files";
import { historyDirectory } from "../history-lineage";
import { type IdentifiedVersion, readDeployedVersions } from "../history-store";
import {
  type MockupView,
  type PictureDigest,
  picturesOf,
  readPicture,
  readViews,
  versionDigest,
} from "../history-views";
import { type MockupName, parseMockupName } from "../model";
import { listQuestions } from "../questions";
import type { MockupQuestion } from "../questions-file";
import {
  customerConversations,
  type StagingConversation,
  type StagingWorkspace,
} from "./conversations";

export type { StagingConversation, StagingWorkspace } from "./conversations";

/** A question the customer reads on the staging: open, to process or answered, never a draft, with its last answer once one came. */
export interface StagingQuestion {
  id: number;
  number: string;
  text: string;
  detail?: string;
  addressee?: string;
  link?: { page: string } | { flow: string };
  status: "open" | "to_process" | "answered";
  answer?: string;
}

/** A version older than the one shown: its number, when it was made, and whether the Studio drew it, which a version made before it drew versions is not. */
export interface StagingVersion {
  number: number;
  at: string;
  drawn: boolean;
}

/** What the staging shows of an older version, read from its own view when it is picked: its title, pages, diagram, spaces and flows as they were. */
export interface StagingVersionView extends Pick<
  MockupView,
  "title" | "pages" | "diagram" | "spaces" | "flows"
> {
  number: number;
  at: string;
}

/**
 * What the staging shows of a mockup, read from the files it was deployed
 * with: the newest version drawn whole, its view, every older version, the
 * questions for the customer and the conversations on the customer's
 * comments. Nothing else of those files reaches it: no note of the team, no
 * draft question, no reply the AI proposes, no summary or author of a
 * version, and no comment or answer another workspace wrote on the staging.
 */
export interface StagingFile extends Pick<
  MockupView,
  "title" | "pages" | "diagram" | "spaces" | "flows"
> {
  mockup: MockupName;
  version: number;
  at: string;
  versions: StagingVersion[];
  questions: StagingQuestion[];
  conversations: StagingConversation[];
}

/** The ids of the pages and the states `view` draws. */
function drawnIds(view: Pick<MockupView, "pages">): Set<string> {
  return new Set(
    view.pages.flatMap(({ id, states = [] }) => [
      id,
      ...states.map((state) => state.id),
    ]),
  );
}

/** Whether `view` was drawn from `version` as it is now. */
const isDrawnFrom = (
  view: MockupView | undefined,
  { version }: IdentifiedVersion,
) => view?.content === versionDigest(version);

/** The questions of `questions` the customer reads, as the customer file holds them: a link to a page or a flow the view does not show goes, and so does an answer another workspace than `tenant` wrote on the staging. A question only other workspaces answered is open to `tenant`. */
function customerQuestions(
  questions: readonly MockupQuestion[],
  view: Pick<MockupView, "flows">,
  drawn: ReadonlySet<string>,
  tenant: string | undefined,
): StagingQuestion[] {
  const flows = new Set(view.flows.map(({ id }) => id));
  return questions.flatMap((question): StagingQuestion[] => {
    if (question.status === "draft") return [];
    const { link } = question;
    const isShown =
      link !== undefined &&
      ("page" in link ? drawn.has(link.page) : flows.has(link.flow));
    const answers = question.answers ?? [];
    const seen = answers.filter(
      ({ workspace }) => workspace === undefined || workspace === tenant,
    );
    const answer = seen.at(-1)?.text;
    const status =
      answers.length > 0 && seen.length === 0 ? "open" : question.status;
    return [
      {
        id: question.id,
        number: question.number,
        text: question.text,
        ...(question.detail && { detail: question.detail }),
        ...(question.addressee && { addressee: question.addressee }),
        ...(isShown && link && { link }),
        status,
        ...(status !== "open" && answer !== undefined && { answer }),
      },
    ];
  });
}

/** What `read` answers, or undefined, with a warning, when a file it reads does not read, as a merge conflict leaves it: that part of the mockup goes, not the staging. */
async function readable<Result>(
  name: MockupName,
  what: string,
  read: () => Promise<Result>,
): Promise<Result | undefined> {
  try {
    return await read();
  } catch (error) {
    Logging.Warn(
      `[DMS] mockup "${name}": its ${what} could not be read for the staging`,
      error,
    );
    return undefined;
  }
}

/** The newest version of `versions` whose view was drawn from it as it is, with that view, and the versions before it. */
function shownOf(
  versions: readonly IdentifiedVersion[],
  views: ReadonlyMap<number, MockupView>,
) {
  for (let index = versions.length - 1; index >= 0; index -= 1) {
    const entry = versions[index];
    const view = entry && views.get(entry.id);
    if (entry && view && isDrawnFrom(view, entry)) {
      return { entry, view, older: versions.slice(0, index).reverse() };
    }
  }
  return undefined;
}

/** The version of `name` the staging shows, with its view, and each older version with the view drawn from it as it is, if any. */
async function readShown(mockupsDir: string, name: MockupName) {
  const [versions, views] = await Promise.all([
    readDeployedVersions(mockupsDir, name),
    readViews(historyDirectory(mockupsDir, name)),
  ]);
  const shown = shownOf(versions, views);
  if (!shown) return undefined;
  return {
    ...shown,
    older: shown.older.map((version) => {
      const view = views.get(version.id);
      return { version, view: isDrawnFrom(view, version) ? view : undefined };
    }),
  };
}

/** What the staging shows of a mockup to a workspace, and the keys of the rows of that workspace its conversations hold already. */
export interface StagingRead {
  file: StagingFile;
  held: ReadonlySet<string>;
}

/**
 * What the staging shows of `name` to `workspace`, as {@link StagingFile}
 * says; undefined when no version of it was drawn whole. A version drawn
 * but changed since, or whose draw a commit cut short, shows the one before
 * it. Without a workspace, it holds only what every workspace reads. Reads
 * the mockup's files and writes none.
 */
export async function readStagingFile(
  mockupsDir: string,
  name: MockupName,
  workspace?: StagingWorkspace,
): Promise<StagingRead | undefined> {
  const shown = await readShown(mockupsDir, name);
  if (!shown) return undefined;
  const { entry, view, older } = shown;
  const drawn = drawnIds(view);
  const [notes, questions] = await Promise.all([
    readable(name, "comments", () => listAnnotations(name, mockupsDir)),
    readable(name, "questions", () => listQuestions(name, mockupsDir)),
  ]);
  const { conversations, held } = customerConversations(
    notes ?? [],
    view,
    workspace,
  );
  const file: StagingFile = {
    mockup: name,
    version: entry.version.seq,
    at: entry.version.at,
    title: view.title,
    pages: view.pages,
    diagram: view.diagram,
    spaces: view.spaces,
    flows: view.flows,
    versions: older.map(({ version, view: old }) => ({
      number: version.version.seq,
      at: version.version.at,
      drawn: old !== undefined,
    })),
    questions: customerQuestions(
      questions?.questions ?? [],
      view,
      drawn,
      workspace?.tenant,
    ),
    conversations,
  };
  return { file, held };
}

/** The mockups of `mockupsDir` the staging shows, each with what it shows of it. */
export async function listStagingFiles(
  mockupsDir: string,
): Promise<StagingFile[]> {
  let entries: string[];
  try {
    entries = await readdir(mockupsDir);
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return [];
    throw error;
  }
  const names = entries.flatMap((entry) => parseMockupName(entry) ?? []);
  const files = await Promise.all(
    names.map((name) =>
      readable(name, "files", () => readStagingFile(mockupsDir, name)),
    ),
  );
  return files.flatMap((read) => (read ? [read.file] : []));
}

/** What the staging shows of the version `number` of `name`, older than the one it shows, from the view drawn from it; undefined when it has none, or is not an older version. */
export async function readStagingVersion(
  mockupsDir: string,
  name: MockupName,
  number: number,
): Promise<StagingVersionView | undefined> {
  const shown = await readShown(mockupsDir, name);
  const old = shown?.older.find(
    ({ version }) => version.version.seq === number,
  );
  if (!old?.view) return undefined;
  const { title, pages, diagram, spaces, flows } = old.view;
  return {
    number,
    at: old.version.version.at,
    title,
    pages,
    diagram,
    spaces,
    flows,
  };
}

/** The bytes and type of the picture `digest` of `name`, when the staging shows it in the version it shows or in an older one. */
export async function readStagingPicture(
  mockupsDir: string,
  name: MockupName,
  digest: PictureDigest,
): Promise<{ bytes: Buffer; type: string } | undefined> {
  const shown = await readShown(mockupsDir, name);
  if (!shown) return undefined;
  const isShown = [shown.view, ...shown.older.map(({ view }) => view)].some(
    (view) => view !== undefined && picturesOf(view).has(digest),
  );
  return isShown
    ? readPicture(historyDirectory(mockupsDir, name), digest)
    : undefined;
}
