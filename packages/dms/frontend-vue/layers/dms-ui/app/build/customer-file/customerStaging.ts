import type { JsonValue } from "../../../../dms-core/app/types/json";
import {
  type CustomerAnswer,
  type CustomerComment,
  type CustomerQuestionAnswer,
  fileTargets,
  parseAnswer,
  parseComment,
  parseQuestionAnswer,
} from "./customerComments";
import type {
  CustomerFileData,
  CustomerImage,
  CustomerPicture,
} from "./customerFile";
import type { CustomerLive, LiveList } from "./customerLive";

/** The staging Studio's routes, apart from the development Studio's. */
const STAGING_API = "/api/studio";

/** The route of the staging Studio for the mockup `name`, followed by `suffix`; the list without a name. */
export function stagingEndpoint(name?: string, suffix = ""): string {
  return name === undefined
    ? STAGING_API
    : `${STAGING_API}/${encodeURIComponent(name)}${suffix}`;
}

/** The URL of the image `digest` of the file prepared for `name`, on the API's own `baseURL`, which the session cookie authenticates an image request on. */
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
  space?: string;
  comment?: string;
  question?: number;
  author: string;
  mine: boolean;
}

/** What `GET /api/studio/:name` answers: the file prepared for the staging, whose images are named by their digest, and what the members wrote on it. */
export interface StagingMockup {
  file: CustomerFileData;
  feedback: StagingFeedback[];
}

/** A mockup of `GET /api/studio`. */
export interface StagingSummary {
  name: string;
  title: string;
  pages: number;
  version?: number;
  comments: number;
  /** The digest of the small picture of its first page. */
  image?: string;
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
  ...(entry.space !== undefined && { space: entry.space }),
});

/**
 * What the member's own words and the other members' are, for `file` shown
 * live: only those it can show, on a page, a conversation or an open
 * question it holds, a reply also on a comment a member wrote on one of its
 * pages. A comment shows only in a file of the space it was written in, or
 * of every space when it was, as a customer's conversation does. The others
 * stay saved, so a later file that holds their page or their question again
 * shows them.
 */
export function liveOf(
  feedback: readonly StagingFeedback[],
  file: Pick<
    CustomerFileData,
    "pages" | "conversations" | "questions" | "space"
  >,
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
    pages.has(entry.page) &&
    entry.space === file.space?.id;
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

/** A request that saves one of the member's words, as the staging routes take it. */
export interface StagingSave {
  /** The key of the entry it saves, in its {@link SavedList}. */
  key: string;
  method: "PUT" | "DELETE";
  /** Under `/api/studio/<name>`. */
  path: string;
  body?: Record<string, string | number>;
}

/** What the Studio last saved of one list, by the key of each entry: its path and its body. */
export type SavedList = Map<
  string,
  { path: string; body: Record<string, string | number> }
>;

const commentSaved = ({ id, page, x, y, text }: CustomerComment) =>
  [id, { path: `/comments/${id}`, body: { page, x, y, text } }] as const;

const replySaved = ({ id, comment, text }: CustomerAnswer) =>
  [id, { path: `/replies/${id}`, body: { comment, text } }] as const;

const answerSaved = ({ question, text }: CustomerQuestionAnswer) =>
  [String(question), { path: `/answers/${question}`, body: { text } }] as const;

/** What the Studio holds saved of each list of the member's words the file starts with. */
export function savedOf(live: CustomerLive): Record<LiveList, SavedList> {
  return {
    comments: new Map(live.comments.map(commentSaved)),
    answers: new Map(live.answers.map(replySaved)),
    questions: new Map(live.questions.map(answerSaved)),
  };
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
    if (JSON.stringify(before?.body) === JSON.stringify(entry.body)) continue;
    saves.push({ key, method: "PUT", ...entry });
  }
  for (const [key, { path, body }] of saved) {
    if (next.has(key)) continue;
    saves.push(
      path.startsWith("/comments/")
        ? { key, method: "DELETE", path }
        : { key, method: "PUT", path, body: { ...body, text: "" } },
    );
  }
  return saves;
}

/** The bytes and type of the data URL `url`. */
function bytesOf(url: string) {
  const [head = "", data = ""] = url.split(",", 2);
  const type = head.replace(/^data:/, "").replace(/;base64$/, "");
  return {
    bytes: Uint8Array.from(atob(data), (char) => char.charCodeAt(0)),
    type,
  };
}

async function hexDigest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** `data` with each picture named by `rename`. */
function withPictures(
  data: CustomerFileData,
  rename: (key: CustomerImage) => CustomerImage,
): CustomerFileData {
  const named = (picture: CustomerPicture): CustomerPicture => ({
    ...picture,
    thumbnail: rename(picture.thumbnail),
    full: rename(picture.full),
  });
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      ...(page.picture && { picture: named(page.picture) }),
      ...(page.states && {
        states: page.states.map((state) => ({
          ...state,
          ...(state.picture && { picture: named(state.picture) }),
        })),
      }),
    })),
    versions: data.versions.map((version) => ({
      ...version,
      pictures: Object.fromEntries(
        Object.entries(version.pictures).map(([page, picture]) => [
          page,
          named(picture),
        ]),
      ),
    })),
  };
}

/**
 * The file `data` as the staging keeps it: each image, whose data URL `urls`
 * holds by its key, named by the SHA-1 digest of its bytes, which the Studio
 * sends apart.
 */
export async function preparedOf(
  data: CustomerFileData,
  urls: ReadonlyMap<CustomerImage, string>,
): Promise<{ file: CustomerFileData; images: Map<string, Blob> }> {
  const digests = new Map<CustomerImage, string>();
  const images = new Map<string, Blob>();
  for (const [key, url] of urls) {
    const { bytes, type } = bytesOf(url);
    const digest = await hexDigest(bytes);
    digests.set(key, digest);
    images.set(digest, new Blob([bytes], { type }));
  }
  return {
    file: withPictures(data, (key) => digests.get(key) ?? key),
    images,
  };
}
