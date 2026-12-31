import type { JsonValue } from "../../../../dms-core/app/types/json";
import { textDigest } from "../../../../dms-core/app/utils/textDigest";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { decodeBase64Url, encodeBase64Url } from "../utils/base64Url";
import { isJsonValue, isObjectValue } from "../utils/json";
import { OVERVIEW_FRAME_WIDTH } from "../utils/mockupOverview";

/** The most a comment holds, as the note the Studio makes of it does. */
export const COMMENT_MAX_LENGTH = 2000;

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
}

/** The customer's answer to the replies of the team on one of their earlier comments. */
export interface CustomerAnswer {
  id: string;
  /** The id of the comment it answers. */
  comment: string;
  text: string;
  /** When the customer last changed it, on their clock: a mail sent before carries an older one. */
  at: string;
}

/** The comments and answers of one mail or file, and the mockup they were written on. */
export interface CustomerComments {
  mockup: string;
  comments: CustomerComment[];
  answers: CustomerAnswer[];
}

const CODE_START = "[DMS-STUDIO-1.";
const CODE = /\[DMS-STUDIO-1\.([\w-]+)\.([\da-z]+)\]/g;

/** What a mail client puts into a long line: spaces, line ends, the `>` of a quoted mail and the `=` of an encoded one. No code holds one of them. */
const MAIL_NOISE = /[\s>=\u200B]/g;

/** The code that carries `comments` and `answers` in a mail or a text file, whole: {@link readComments} needs nothing else of the text around it. A code with no answer is the one a file wrote before answers. */
export function commentsCode({
  mockup,
  comments,
  answers,
}: CustomerComments): string {
  const payload = encodeBase64Url(
    JSON.stringify([
      mockup,
      comments.map(({ id, page, x, y, text }) => [id, page, x, y, text]),
      ...(answers.length > 0
        ? [answers.map(({ id, comment, text, at }) => [id, comment, text, at])]
        : []),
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
  const { id, page, x, y, text } = entry;
  const isComment =
    isString(id) &&
    COMMENT_ID.test(id) &&
    isText(page, MAX_PAGE_ID_LENGTH) &&
    isWithin(x, OVERVIEW_FRAME_WIDTH) &&
    isWithin(y, MAX_PAGE_HEIGHT) &&
    isText(text, COMMENT_MAX_LENGTH) &&
    text.trim() !== "";
  return isComment ? { id, page, x, y, text } : undefined;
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
    isString(at) &&
    INSTANT.test(at);
  return isAnswer ? { id, comment, text, at } : undefined;
}

function parsePayload(payload: string): CustomerComments | undefined {
  const value: unknown = JSON.parse(decodeBase64Url(payload));
  if (!isJsonValue(value) || !Array.isArray(value)) return undefined;
  const [mockup, entries, answerEntries = []] = value;
  if (
    !isText(mockup, MAX_PAGE_ID_LENGTH) ||
    !Array.isArray(entries) ||
    !Array.isArray(answerEntries)
  ) {
    return undefined;
  }
  const comments = entries
    .map((entry) => {
      if (!Array.isArray(entry)) return undefined;
      const [id, page, x, y, text] = entry;
      return parseComment({ id, page, x, y, text });
    })
    .filter((comment) => comment !== undefined);
  const answers = answerEntries
    .map((entry) => {
      if (!Array.isArray(entry)) return undefined;
      const [id, comment, text, at] = entry;
      return parseAnswer({ id, comment, text, at });
    })
    .filter((answer) => answer !== undefined);
  return comments.length === entries.length &&
    answers.length === answerEntries.length
    ? { mockup, comments, answers }
    : undefined;
}

/** What reading a pasted mail or a dropped file answers: its comments, or why there are none: no code in it, or one that was cut, changed or not written by the file. */
export type CommentsReading =
  ({ ok: true } & CustomerComments) | { ok: false; reason: "none" | "broken" };

/**
 * The comments and answers of a customer in `pasted`, a mail or the text file
 * the exported file saved, whatever a mail client did to its lines. Several
 * mails pasted together add up; the first text wins for a comment they
 * repeat, as a mail quotes the ones before it under its own, and the one the
 * customer changed last for an answer. Nothing is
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
    for (const comment of read.comments) {
      if (!comments.has(comment.id)) comments.set(comment.id, comment);
    }
    for (const answer of read.answers) {
      const known = answers.get(answer.id);
      if (!known || answer.at > known.at) answers.set(answer.id, answer);
    }
  }
  return mockup === undefined ||
    comments.size + answers.size === 0 ||
    comments.size > MAX_COMMENTS ||
    answers.size > MAX_COMMENTS
    ? broken
    : {
        ok: true,
        mockup,
        comments: [...comments.values()],
        answers: [...answers.values()],
      };
}
