import { readdir } from "node:fs/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import { listAnnotations, type MockupAnnotation } from "../annotations";
import { isCustomerNote, type ReplyOutcome } from "../annotations-file";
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
  type ViewPicture,
} from "../history-views";
import { type MockupName, parseMockupName } from "../model";
import { statePageId } from "../page-states";
import { listQuestions } from "../questions";
import type { MockupQuestion } from "../questions-file";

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

/** A comment of the customer the team replied to, as the customer file shows it: their words, then each answer and reply. */
export interface StagingConversation {
  id: string;
  page?: string;
  version?: number;
  messages: {
    from: "customer" | "team";
    text: string;
    outcome?: ReplyOutcome;
  }[];
}

/** A version older than the one shown: its number, when it was made, and the picture of each page and state of the one shown that its view holds; none when it was made before the Studio drew versions. */
export interface StagingVersion {
  number: number;
  at: string;
  pictures: Record<string, ViewPicture>;
}

/**
 * What the staging shows of a mockup, read from the files it was deployed
 * with: the newest version drawn whole, its view, every older version, the
 * questions for the customer and the conversations on the customer's
 * comments. Nothing else of those files reaches it: no note of the team, no
 * draft question, no reply the AI proposes, and no summary or author of a
 * version.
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

/** The picture of each page and state of `drawn` that `view` holds. */
function picturesIn(
  view: MockupView,
  drawn: ReadonlySet<string>,
): StagingVersion["pictures"] {
  const pictures: StagingVersion["pictures"] = {};
  for (const page of view.pages) {
    for (const entry of [page, ...(page.states ?? [])]) {
      if (entry.picture && drawn.has(entry.id))
        pictures[entry.id] = entry.picture;
    }
  }
  return pictures;
}

/** The questions of `questions` the customer reads, as the customer file holds them: a link to a page or a flow the view does not show goes. */
function customerQuestions(
  questions: readonly MockupQuestion[],
  view: Pick<MockupView, "flows">,
  drawn: ReadonlySet<string>,
): StagingQuestion[] {
  const flows = new Set(view.flows.map(({ id }) => id));
  return questions.flatMap((question): StagingQuestion[] => {
    if (question.status === "draft") return [];
    const { link } = question;
    const isShown =
      link !== undefined &&
      ("page" in link ? drawn.has(link.page) : flows.has(link.flow));
    const answer = question.answers?.at(-1)?.text;
    return [
      {
        id: question.id,
        number: question.number,
        text: question.text,
        ...(question.detail && { detail: question.detail }),
        ...(question.addressee && { addressee: question.addressee }),
        ...(isShown && link && { link }),
        status: question.status,
        ...(question.status !== "open" && answer !== undefined && { answer }),
      },
    ];
  });
}

const CUSTOMER_PREFIX = "customer-";

/**
 * The conversations on the customer's comments written in a file of every
 * space that the team replied to, each on the page or state of `view` it is
 * on: the customer's words, their answers and the team's replies. The reply
 * the AI proposes, which waits for the team, stays out, and so does a note
 * of the team.
 */
function customerConversations(
  notes: readonly MockupAnnotation[],
  view: Pick<MockupView, "pages">,
): StagingConversation[] {
  const statesOf = new Map(
    view.pages.map(({ id, states = [] }) => [
      id,
      new Set(states.map((state) => state.id)),
    ]),
  );
  return notes.flatMap((note): StagingConversation[] => {
    if (!isCustomerNote(note) || note.fileSpace !== undefined) return [];
    const messages = note.messages ?? [];
    if (!messages.some((message) => message.from === "team")) return [];
    const { page, state, version } = note;
    const states = page === undefined ? undefined : statesOf.get(page);
    return [
      {
        id: note.id.slice(CUSTOMER_PREFIX.length),
        ...(version !== undefined && { version }),
        ...(page !== undefined &&
          states && {
            page:
              state !== undefined && states.has(statePageId(page, state))
                ? statePageId(page, state)
                : page,
          }),
        messages: [
          { from: "customer", text: note.importedText ?? note.text },
          ...messages.map(({ from, text, outcome }) => ({
            from,
            text,
            ...(from === "team" && outcome && { outcome }),
          })),
        ],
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

/**
 * What the staging shows of `name`, as {@link StagingFile} says; undefined
 * when no version of it was drawn whole. A version drawn but changed since,
 * or whose draw a commit cut short, shows the one before it. Reads the
 * mockup's files and writes none.
 */
export async function readStagingFile(
  mockupsDir: string,
  name: MockupName,
): Promise<StagingFile | undefined> {
  const folder = historyDirectory(mockupsDir, name);
  const [versions, views] = await Promise.all([
    readDeployedVersions(mockupsDir, name),
    readViews(folder),
  ]);
  const shown = shownOf(versions, views);
  if (!shown) return undefined;
  const { entry, view, older } = shown;
  const drawn = drawnIds(view);
  const [notes, questions] = await Promise.all([
    readable(name, "comments", () => listAnnotations(name, mockupsDir)),
    readable(name, "questions", () => listQuestions(name, mockupsDir)),
  ]);
  return {
    mockup: name,
    version: entry.version.seq,
    at: entry.version.at,
    title: view.title,
    pages: view.pages,
    diagram: view.diagram,
    spaces: view.spaces,
    flows: view.flows,
    versions: older.map((version) => {
      const old = views.get(version.id);
      return {
        number: version.version.seq,
        at: version.version.at,
        pictures:
          old && isDrawnFrom(old, version) ? picturesIn(old, drawn) : {},
      };
    }),
    questions: customerQuestions(questions?.questions ?? [], view, drawn),
    conversations: customerConversations(notes ?? [], view),
  };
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
  return files.flatMap((file) => (file ? [file] : []));
}

/** Every picture `file` shows, by its digest: those of its pages and states, and those of the older versions. */
function picturesShown(file: StagingFile): Set<PictureDigest> {
  const shown = picturesOf(file);
  for (const version of file.versions) {
    for (const picture of Object.values(version.pictures)) {
      shown.add(picture.thumbnail);
      shown.add(picture.full);
    }
  }
  return shown;
}

/** The bytes and type of the picture `digest` of `file`, when `file` shows it. */
export async function readStagingPicture(
  mockupsDir: string,
  file: StagingFile,
  digest: PictureDigest,
): Promise<{ bytes: Buffer; type: string } | undefined> {
  if (!picturesShown(file).has(digest)) return undefined;
  return readPicture(historyDirectory(mockupsDir, file.mockup), digest);
}
