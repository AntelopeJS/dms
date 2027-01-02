import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isObjectValue } from "../utils/json";
import {
  type CustomerAnswer,
  type CustomerComment,
  type CustomerQuestionAnswer,
  fileTargets,
  parseAnswer,
  parseComment,
  parseQuestionAnswer,
} from "./customerComments";
import type { CustomerFileData, CustomerVersionView } from "./customerFile";
import type { CustomerLive, LiveList, LiveOwnChange } from "./customerLive";

/** The staging Studio's routes, apart from the development Studio's. */
const STAGING_API = "/api/studio";

/** The route of the staging Studio for the mockup `name`, followed by `suffix`; the list without a name. */
export function stagingEndpoint(name?: string, suffix = ""): string {
  return name === undefined
    ? STAGING_API
    : `${STAGING_API}/${encodeURIComponent(name)}${suffix}`;
}

/** The live route of the staging Studio for the mockup `name`, followed by `suffix`: under `/api/realtime`, which a balancer sends to the server that holds the browser's stream. */
export function liveEndpoint(name: string, suffix: string): string {
  return `/api/realtime/studio/${encodeURIComponent(name)}${suffix}`;
}

/** The URL of the picture `digest` of the mockup `name` on the staging, on the API's own `baseURL`, which the session cookie authenticates an image request on. */
export function stagingImageUrl(
  baseURL: string | undefined,
  name: string,
  digest: string,
): string {
  const origin = baseURL?.replace(/\/+$/, "") ?? "";
  return `${origin}${stagingEndpoint(name, `/images/${digest}`)}`;
}

/** A comment, reply or answer a member wrote on the staging, as `GET /api/studio/:name` answers it. */
export interface StagingFeedback {
  id: string;
  kind: "comment" | "reply" | "answer";
  text: string;
  at: string;
  version?: number;
  page?: string;
  x?: number;
  y?: number;
  comment?: string;
  question?: number;
  author: string;
  mine: boolean;
}

/** What the staging shows of a mockup, as `GET /api/studio/:name` answers it: the newest version drawn whole, whose pictures are named by their digest, and every older version, with the day each was made and whether the Studio drew it. */
export interface StagingFile extends Pick<
  CustomerFileData,
  | "title"
  | "pages"
  | "diagram"
  | "spaces"
  | "flows"
  | "questions"
  | "conversations"
> {
  mockup: string;
  version: number;
  at: string;
  versions: { number: number; at: string; drawn: boolean }[];
}

/** What `GET /api/studio/:name/versions/:number` answers: what an older version shows, from its own view. */
export interface StagingVersionView extends CustomerVersionView {
  number: number;
  at: string;
}

/** What `GET /api/studio/:name` answers: what the staging shows of the mockup, and what the members wrote on it. */
export interface StagingMockup {
  file: StagingFile;
  feedback: StagingFeedback[];
}

/** A mockup of `GET /api/studio`. */
export interface StagingSummary {
  name: string;
  title: string;
  pages: number;
  version: number;
  comments: number;
  /** The digest of the small picture of its first page. */
  image?: string;
}

/** `file` as the customer file shows it, worded in the reader's language: `texts`, `locale`, and each day as `dateOf` writes it. */
export function customerFileOf(
  file: StagingFile,
  {
    texts,
    locale,
    dateOf,
  }: Pick<CustomerFileData, "texts" | "locale"> & {
    dateOf: (at: string) => string;
  },
): CustomerFileData {
  const { mockup, version, at, versions, ...shown } = file;
  return {
    ...shown,
    id: `${mockup}-${version}`,
    mockup,
    locale,
    replyTo: "",
    exportedOn: dateOf(at),
    version,
    versions: versions.map(({ number, at: made, drawn }) => ({
      number,
      sentOn: dateOf(made),
      pictures: {},
      drawn,
    })),
    texts,
  };
}

const liveComment = (
  entry: StagingFeedback,
  page: string,
): CustomerComment => ({
  id: entry.id,
  page,
  x: entry.x ?? 0,
  y: entry.y ?? 0,
  text: entry.text,
  at: entry.at,
  ...(entry.version !== undefined && { version: entry.version }),
});

/**
 * What the member's own words and the other members' are, for `file` shown
 * live: only those it can show, on a page, a conversation or an open
 * question it holds, a reply also on a comment a member wrote on one of its
 * pages. The others stay saved, so a later version that holds their page or
 * their question again shows them.
 */
export function liveOf(
  feedback: readonly StagingFeedback[],
  file: Pick<CustomerFileData, "pages" | "conversations" | "questions">,
): CustomerLive {
  const live: CustomerLive = {
    comments: [],
    answers: [],
    questions: [],
    others: { comments: [], replies: [], answers: [] },
  };
  const { pages, conversations, questions } = fileTargets(file);
  const isShown = (
    entry: StagingFeedback,
  ): entry is StagingFeedback & { page: string } =>
    entry.kind === "comment" &&
    entry.page !== undefined &&
    pages.has(entry.page);
  for (const entry of feedback) {
    if (isShown(entry)) conversations.add(entry.id);
  }
  for (const entry of feedback) {
    const { id, text, at, author, mine } = entry;
    if (isShown(entry)) {
      const comment = liveComment(entry, entry.page);
      if (mine) live.comments.push(comment);
      else live.others.comments.push({ ...comment, author });
    } else if (entry.kind === "reply" && entry.comment !== undefined) {
      if (!conversations.has(entry.comment)) continue;
      const reply = { id, comment: entry.comment, text };
      if (mine) live.answers.push({ ...reply, at });
      else live.others.replies.push({ ...reply, author });
    } else if (entry.kind === "answer" && entry.question !== undefined) {
      if (!questions.has(entry.question)) continue;
      const answer = { question: entry.question, text };
      if (mine) live.questions.push({ ...answer, at });
      else live.others.answers.push({ ...answer, author });
    }
  }
  return live;
}

const FEEDBACK_KINDS = new Set<JsonValue>(["comment", "reply", "answer"]);

const isOptional = (
  value: JsonValue | undefined,
  is: (value: JsonValue) => boolean,
) => value === undefined || is(value);

/** Whether `value` is a comment, reply or answer as the staging's live feed sends it, which reads as `GET /api/studio/:name` answers it. */
export function isStagingFeedback(
  value: JsonValue,
): value is JsonValue & StagingFeedback {
  if (!isObjectValue(value)) return false;
  const { id, kind, text, at, author, mine } = value;
  return (
    isString(id) &&
    FEEDBACK_KINDS.has(kind ?? null) &&
    isString(text) &&
    isString(at) &&
    isString(author) &&
    typeof mine === "boolean" &&
    [value.version, value.x, value.y, value.question].every((field) =>
      isOptional(field, isNumber),
    ) &&
    [value.page, value.comment].every((field) => isOptional(field, isString))
  );
}

/** Whether `at` comes after `than`, both times the staging gave; true when either is unknown. */
const isLater = (at: string | undefined, than: string | undefined) =>
  at === undefined || than === undefined || at > than;

/**
 * What of the member's own words changed elsewhere since the Studio saved
 * `saved`, now that the staging holds `live`, as it read it at `readAt`:
 * each entry of a list it holds in a later version, and each key it no
 * longer holds that the Studio did not write after that read. `saved` takes
 * the change in, so the file handing it back saves nothing. A word the
 * Studio took back stays taken back until a frame no longer holds it.
 */
export function takeOwnChanges(
  saved: Record<LiveList, SavedList>,
  live: CustomerLive,
  readAt?: string,
): Partial<Record<LiveList, LiveOwnChange<object>>> {
  const entries: Record<LiveList, Map<string, object>> = {
    comments: new Map(live.comments.map((entry) => [entry.id, entry])),
    answers: new Map(live.answers.map((entry) => [entry.id, entry])),
    questions: new Map(
      live.questions.map((entry) => [String(entry.question), entry]),
    ),
  };
  const held = savedOf(live);
  const own: Partial<Record<LiveList, LiveOwnChange<object>>> = {};
  for (const list of ["comments", "answers", "questions"] as const) {
    const kept = saved[list];
    const now = held[list];
    const gone = [...kept].flatMap(([key, before]) => {
      if (now.has(key) || !isLater(readAt, before.at)) return [];
      kept.delete(key);
      return before.isGone ? [] : key;
    });
    const set = [...now].flatMap(([key, entry]) => {
      const before = kept.get(key);
      if (before && !isLater(entry.at, before.at)) return [];
      kept.set(key, entry);
      if (!before?.isGone && sameBody(before, entry)) return [];
      return entries[list].get(key) ?? [];
    });
    if (set.length > 0 || gone.length > 0) own[list] = { set, gone };
  }
  return own;
}

/** A request that saves one of the member's words, as the staging routes take it. */
export interface StagingSave {
  /** The key of the entry it saves, in its {@link SavedList}. */
  key: string;
  method: "PUT" | "DELETE";
  /** Under `/api/studio/<name>`. */
  path: string;
  body?: Record<string, string | number>;
}

/** One of the member's words as the Studio last saved it: its path and its body. */
export interface SavedEntry {
  path: string;
  body: Record<string, string | number>;
  /** When the staging last wrote the row the Studio holds, ISO 8601; absent in a list the file handed. */
  at?: string;
  /** Taken back by the Studio, until a frame no longer holds it. */
  isGone?: true;
}

/** What the Studio last saved of one list, by the key of each entry. */
export type SavedList = Map<string, SavedEntry>;

const sameBody = (before: SavedEntry | undefined, entry: SavedEntry) =>
  JSON.stringify(before?.body) === JSON.stringify(entry.body);

const commentSaved = ({ id, page, x, y, text }: CustomerComment) =>
  [id, { path: `/comments/${id}`, body: { page, x, y, text } }] as const;

const replySaved = ({ id, comment, text }: CustomerAnswer) =>
  [id, { path: `/replies/${id}`, body: { comment, text } }] as const;

const answerSaved = ({ question, text }: CustomerQuestionAnswer) =>
  [String(question), { path: `/answers/${question}`, body: { text } }] as const;

/** `toSaved`, with the time the staging gave the entry. */
const stamped =
  <Entry extends { at?: string }>(
    toSaved: (entry: Entry) => readonly [string, SavedEntry],
  ) =>
  (entry: Entry): [string, SavedEntry] => {
    const [key, saved] = toSaved(entry);
    return [key, { ...saved, at: entry.at }];
  };

/** What the Studio holds saved of each list of the member's words `live` holds, each at the time the staging gave it. */
export function savedOf(live: CustomerLive): Record<LiveList, SavedList> {
  return {
    comments: new Map(live.comments.map(stamped(commentSaved))),
    answers: new Map(live.answers.map(stamped(replySaved))),
    questions: new Map(live.questions.map(stamped(answerSaved))),
  };
}

/** The time the staging gave the row a save wrote, from its answer; none for one that took a word back. */
export function savedAtOf(answer: JsonValue): string | undefined {
  if (!isObjectValue(answer)) return undefined;
  const { reply, answer: written } = answer;
  const row = isObjectValue(reply)
    ? reply
    : isObjectValue(written)
      ? written
      : answer;
  return isString(row.at) ? row.at : undefined;
}

/** Takes in `kept` a save of `key` the staging answered: `entry` as written at `at`, or, without it, the word taken back. */
export function keepSaved(
  kept: SavedList,
  key: string,
  entry: SavedEntry | undefined,
  at: string | undefined,
): void {
  const before = kept.get(key);
  if (entry) kept.set(key, { path: entry.path, body: entry.body, at });
  else if (before) kept.set(key, { ...before, isGone: true });
}

/** The entries of `list` the file handed, each by its key, as {@link SavedList} keeps them; an entry the file does not write is left out. */
export function savedListOf(
  list: LiveList,
  entries: readonly JsonValue[],
): SavedList {
  if (list === "comments") {
    return new Map(
      entries.flatMap((entry) => {
        const comment = parseComment(entry);
        return comment ? [commentSaved(comment)] : [];
      }),
    );
  }
  if (list === "answers") {
    return new Map(
      entries.flatMap((entry) => {
        const reply = parseAnswer(entry);
        return reply ? [replySaved(reply)] : [];
      }),
    );
  }
  return new Map(
    entries.flatMap((entry) => {
      const answer = parseQuestionAnswer(entry);
      return answer ? [answerSaved(answer)] : [];
    }),
  );
}

/**
 * The requests that bring what the Studio saved of a list, `saved`, to what
 * the file hands now, `next`: each entry new or changed is written, and each
 * gone is deleted, a reply or an answer by writing it empty.
 */
export function stagingSaves(saved: SavedList, next: SavedList): StagingSave[] {
  const saves: StagingSave[] = [];
  for (const [key, entry] of next) {
    const before = saved.get(key);
    if (!before?.isGone && sameBody(before, entry)) continue;
    saves.push({ key, method: "PUT", path: entry.path, body: entry.body });
  }
  for (const [key, { path, body, isGone }] of saved) {
    if (next.has(key) || isGone) continue;
    saves.push(
      path.startsWith("/comments/")
        ? { key, method: "DELETE", path }
        : { key, method: "PUT", path, body: { ...body, text: "" } },
    );
  }
  return saves;
}
