import type { JsonValue } from "../../../../dms-core/app/types/json";
import { textDigest } from "../../../../dms-core/app/utils/textDigest";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { decodeBase64Url, encodeBase64Url } from "../utils/base64Url";
import { isJsonValue, isObjectValue } from "../utils/json";
import { OVERVIEW_FRAME_WIDTH } from "../utils/mockupOverview";
import type { CustomerFileData } from "./customerFile";

/** The most a comment holds, as the note the Studio makes of it does. */
export const COMMENT_MAX_LENGTH = 2000;

/** The most an answer to a question holds, as the Studio keeps it. */
export const ANSWER_MAX_LENGTH = 8000;

const MAX_COMMENTS = 500;
const MAX_PAGE_ID_LENGTH = 200;
const MAX_PAGE_HEIGHT = 100_000;
const COMMENT_ID = /^[\w-]{8,32}$/;
/** A time as `Date.prototype.toISOString` writes it. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** A comment a customer pinned on a page of the exported file. */
export interface CustomerComment {
  id: string;
  /** The id of the page it is on. */
  page: string;
  /** Where on the page, in the pixels of a page drawn at the desktop width, from its top left corner. */
  x: number;
  y: number;
  text: string;
  /** When the customer last changed it, on their clock; absent in a mail from a file that sent no time. */
  at?: string;
  /** The version the file it was written in shows; absent in a mail from a file that sent none. */
  version?: number;
  /** The space the file it was written in was exported for; absent from a file of every space. */
  space?: string;
  /** On a comment fetched from the staging, the workspace its author belongs to. */
  workspace?: string;
}

/** The customer's answer to the replies of the team on one of their earlier comments. */
export interface CustomerAnswer {
  id: string;
  /** The id of the comment it answers. */
  comment: string;
  text: string;
  /** When the customer last changed it, on their clock: a mail sent before carries an older one. */
  at: string;
  /** On an answer fetched from the staging, the workspace its author belongs to. */
  workspace?: string;
}

/** The customer's answer to a question of the file, which names the question by its id. */
export interface CustomerQuestionAnswer {
  question: number;
  text: string;
  /** When the customer last changed it, on their clock. */
  at: string;
  /** On an answer fetched from the staging, the id the staging gave its author's answer. */
  id?: string;
  /** On an answer fetched from the staging, the workspace its author belongs to. */
  workspace?: string;
}

/** The comments and answers of one mail or file, and the mockup they were written on. */
export interface CustomerComments {
  mockup: string;
  /** The version the file shows, which its code writes once and each of its comments reads back. */
  version?: number;
  /** The space the file was exported for, which its code writes once and each of its comments reads back. */
  space?: string;
  comments: CustomerComment[];
  answers: CustomerAnswer[];
  questions: CustomerQuestionAnswer[];
}

const CODE_START = "[DMS-STUDIO-1.";
const CODE = /\[DMS-STUDIO-1\.([\w-]+)\.([\da-z]+)\]/g;

/** What a mail client puts into a long line: spaces, line ends, the `>` of a quoted mail and the `=` of an encoded one. No code holds one of them. */
const MAIL_NOISE = /[\s>=\u200B]/g;

/** The code that carries `comments`, `answers`, the answers to `questions`, the file's `version` and its `space` in a mail or a text file, whole: {@link readComments} needs nothing else of the text around it. A code with no answer is the one a file wrote before answers, a comment with no time the one a file wrote before times, a code with no version the one a file wrote before versions, and a code with no space the one of a file of every space or written before spaces. */
export function commentsCode({
  mockup,
  version,
  space,
  comments,
  answers,
  questions,
}: CustomerComments): string {
  const tail: unknown[] = [
    answers.map(({ id, comment, text, at }) => [id, comment, text, at]),
    questions.map(({ question, text, at }) => [question, text, at]),
    ...(version === undefined && space === undefined ? [] : [version ?? null]),
    ...(space === undefined ? [] : [space]),
  ];
  const isEmpty = (slot: unknown) => Array.isArray(slot) && slot.length === 0;
  while (tail.length > 0 && isEmpty(tail.at(-1))) tail.pop();
  const payload = encodeBase64Url(
    JSON.stringify([
      mockup,
      comments.map(({ id, page, x, y, text, at }) => [
        id,
        page,
        x,
        y,
        text,
        ...(at === undefined ? [] : [at]),
      ]),
      ...tail,
    ]),
  );
  return `${CODE_START}${payload}.${textDigest(payload)}]`;
}

const isWithin = (
  value: JsonValue | undefined,
  most: number,
): value is number => isNumber(value) && value >= 0 && value <= most;

const isText = (value: JsonValue | undefined, most: number): value is string =>
  isString(value) && value.length > 0 && value.length <= most;

/** The comment `entry` holds, or undefined when any part of it is not what the file writes. */
export function parseComment(
  entry: JsonValue | undefined,
): CustomerComment | undefined {
  if (!isObjectValue(entry)) return undefined;
  const { id, page, x, y, text, at } = entry;
  const isComment =
    isString(id) &&
    COMMENT_ID.test(id) &&
    isText(page, MAX_PAGE_ID_LENGTH) &&
    isWithin(x, OVERVIEW_FRAME_WIDTH) &&
    isWithin(y, MAX_PAGE_HEIGHT) &&
    isText(text, COMMENT_MAX_LENGTH) &&
    text.trim() !== "" &&
    (at === undefined || isInstant(at));
  return isComment
    ? { id, page, x, y, text, ...(at !== undefined && { at }) }
    : undefined;
}

const isInstant = (value: JsonValue | undefined): value is string =>
  isString(value) && INSTANT.test(value);

const isVersion = (value: JsonValue | undefined): value is number =>
  isNumber(value) && Number.isSafeInteger(value) && value > 0;

/** The answer to a question `entry` holds, or undefined when any part of it is not what the file writes. */
export function parseQuestionAnswer(
  entry: JsonValue | undefined,
): CustomerQuestionAnswer | undefined {
  if (!isObjectValue(entry)) return undefined;
  const { question, text, at } = entry;
  const isAnswer =
    isNumber(question) &&
    Number.isSafeInteger(question) &&
    question > 0 &&
    isText(text, ANSWER_MAX_LENGTH) &&
    text.trim() !== "" &&
    isInstant(at);
  return isAnswer ? { question, text, at } : undefined;
}

/** The answer `entry` holds, or undefined when any part of it is not what the file writes. */
export function parseAnswer(
  entry: JsonValue | undefined,
): CustomerAnswer | undefined {
  if (!isObjectValue(entry)) return undefined;
  const { id, comment, text, at } = entry;
  const isAnswer =
    isString(id) &&
    COMMENT_ID.test(id) &&
    isString(comment) &&
    COMMENT_ID.test(comment) &&
    isText(text, COMMENT_MAX_LENGTH) &&
    text.trim() !== "" &&
    isInstant(at);
  return isAnswer ? { id, comment, text, at } : undefined;
}

function parsePayload(payload: string): CustomerComments | undefined {
  const value: unknown = JSON.parse(decodeBase64Url(payload));
  if (!isJsonValue(value) || !Array.isArray(value)) return undefined;
  const [
    mockup,
    entries,
    answerEntries = [],
    questionEntries = [],
    version = null,
    space,
  ] = value;
  if (
    !isText(mockup, MAX_PAGE_ID_LENGTH) ||
    !Array.isArray(entries) ||
    !Array.isArray(answerEntries) ||
    !Array.isArray(questionEntries) ||
    (version !== null && !isVersion(version)) ||
    (space !== undefined && !isText(space, MAX_PAGE_ID_LENGTH))
  ) {
    return undefined;
  }
  const comments = entries
    .map((entry) => {
      if (!Array.isArray(entry)) return undefined;
      const [id, page, x, y, text, at] = entry;
      const comment = parseComment({ id, page, x, y, text, at });
      return (
        comment && {
          ...comment,
          ...(version !== null && { version }),
          ...(space !== undefined && { space }),
        }
      );
    })
    .filter((comment) => comment !== undefined);
  const answers = answerEntries
    .map((entry) => {
      if (!Array.isArray(entry)) return undefined;
      const [id, comment, text, at] = entry;
      return parseAnswer({ id, comment, text, at });
    })
    .filter((answer) => answer !== undefined);
  const questions = questionEntries
    .map((entry) => {
      if (!Array.isArray(entry)) return undefined;
      const [question, text, at] = entry;
      return parseQuestionAnswer({ question, text, at });
    })
    .filter((answer) => answer !== undefined);
  return comments.length === entries.length &&
    answers.length === answerEntries.length &&
    questions.length === questionEntries.length
    ? { mockup, comments, answers, questions }
    : undefined;
}

/** What reading a pasted mail or a dropped file answers: its comments, or why there are none: no code in it, or one that was cut, changed or not written by the file. */
export type CommentsReading =
  ({ ok: true } & CustomerComments) | { ok: false; reason: "none" | "broken" };

/**
 * The comments and answers of a customer in `pasted`, a mail or the text file
 * the exported file saved, whatever a mail client did to its lines. Several
 * mails pasted together add up; the text the customer changed last wins for a
 * comment or an answer they repeat, and the first one met for a comment with
 * no time, as a mail quotes the ones before it under its own. Nothing is
 * read of a text with any code that is not whole: it comes from outside, so a
 * part of it is never trusted.
 */
export function readComments(pasted: string): CommentsReading {
  const text = pasted.replaceAll(MAIL_NOISE, "");
  const starts = text.split(CODE_START).length - 1;
  if (starts === 0) return { ok: false, reason: "none" };
  const broken = { ok: false, reason: "broken" } as const;
  const comments = new Map<string, CustomerComment>();
  const answers = new Map<string, CustomerAnswer>();
  const questions = new Map<number, CustomerQuestionAnswer>();
  let mockup: string | undefined;
  const codes = [...text.matchAll(CODE)];
  if (codes.length !== starts) return broken;
  for (const [, payload = "", digest] of codes) {
    if (textDigest(payload) !== digest) return broken;
    let read: CustomerComments | undefined;
    try {
      read = parsePayload(payload);
    } catch {
      return broken;
    }
    if (!read || (mockup ?? read.mockup) !== read.mockup) return broken;
    mockup = read.mockup;
    keepNewest(
      comments,
      read.comments,
      ({ id }) => id,
      (comment, known) => isLater(comment.at, known.at),
    );
    keepNewest(answers, read.answers, ({ id }) => id, isWrittenLater);
    keepNewest(
      questions,
      read.questions,
      ({ question }) => question,
      isWrittenLater,
    );
  }
  return mockup === undefined ||
    comments.size + answers.size + questions.size === 0 ||
    Math.max(comments.size, answers.size, questions.size) > MAX_COMMENTS
    ? broken
    : {
        ok: true,
        mockup,
        comments: [...comments.values()],
        answers: [...answers.values()],
        questions: [...questions.values()],
      };
}

/** Puts each of `entries` in `kept` under its key, unless `kept` holds one under that key that the entry is not newer than. */
function keepNewest<K, T>(
  kept: Map<K, T>,
  entries: readonly T[],
  keyOf: (entry: T) => K,
  isNewer: (entry: T, known: T) => boolean,
): void {
  for (const entry of entries) {
    const known = kept.get(keyOf(entry));
    if (!known || isNewer(entry, known)) kept.set(keyOf(entry), entry);
  }
}

const isWrittenLater = (entry: { at: string }, known: { at: string }) =>
  entry.at > known.at;

/** Whether `at` is a later time than `known`; false when either is missing, so the text met first stays. */
const isLater = (at: string | undefined, known: string | undefined) =>
  at !== undefined && known !== undefined && at > known;

/**
 * What a customer's words can go on in `file`, each by its id: a comment on
 * a page or one of its states, an answer on a conversation, an answer to a
 * question on an open one.
 */
export function fileTargets(
  file: Pick<CustomerFileData, "pages" | "conversations" | "questions">,
) {
  return {
    pages: new Set(
      file.pages.flatMap(({ id, states = [] }) => [
        id,
        ...states.map((state) => state.id),
      ]),
    ),
    conversations: new Set(file.conversations.map(({ id }) => id)),
    questions: new Set(
      file.questions.flatMap(({ id, status }) =>
        status === "open" ? [id] : [],
      ),
    ),
  };
}
