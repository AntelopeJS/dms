import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isObjectValue } from "../utils/json";
import {
  type CustomerAnswer,
  type CustomerComment,
  type CustomerQuestionAnswer,
  parseComment,
} from "./customerComments";
import {
  MOCKUP_REPLY_OUTCOMES,
  type MockupReplyOutcome,
} from "../utils/mockupAnnotations";
import type {
  CustomerConversation,
  CustomerMessage,
  CustomerVersionView,
} from "./customerFile";
import { parseVersionView } from "./customerVersionView";

/** The id of the element of a file shown live on the staging Studio that holds its {@link CustomerLive}. */
export const LIVE_DATA_ID = "customer-file-live";

/** What every message between a live file and the Studio around it is marked with. */
export const LIVE_MESSAGE = "dms-studio-live";

/** A comment another member wrote, read only. */
export interface OtherComment extends CustomerComment {
  author: string;
}

/** Another member's reply on a conversation, read only. */
export interface OtherReply {
  id: string;
  comment: string;
  text: string;
  author: string;
}

/** Another member's answer to a question, read only. */
export interface OtherAnswer {
  question: number;
  text: string;
  author: string;
}

/**
 * What a file shown live on the staging Studio starts with: the member's own
 * comments, replies and answers, which they edit and the Studio saves as
 * they change, and the other members', read only.
 */
export interface CustomerLive {
  comments: CustomerComment[];
  answers: CustomerAnswer[];
  questions: CustomerQuestionAnswer[];
  others: {
    comments: OtherComment[];
    replies: OtherReply[];
    answers: OtherAnswer[];
  };
}

/** The lists of a member's own words the file hands the Studio to save. */
export type LiveList = "comments" | "answers" | "questions";

/** Where the member points on the version the file shows: a page and a place on it, in the pixels of a page drawn at the desktop width, or nowhere. */
export interface LivePlace {
  version: number;
  page?: string;
  x?: number;
  y?: number;
}

/** Another member's pointer, as the Studio sends it. */
export interface LiveCursor extends LivePlace {
  id: string;
  /** Their name; empty when they have none. */
  name: string;
}

/** The member's own words of one list that changed elsewhere: those to write over or add, and the keys of those gone. */
export interface LiveOwnChange<Entry = JsonValue> {
  set: Entry[];
  gone: string[];
}

/** What the members wrote, as a reload reads it: the conversations, the other members' words, and the member's own that changed elsewhere. */
export interface LiveFeedback<Entry = JsonValue> {
  type: typeof LIVE_MESSAGE;
  kind: "feedback";
  conversations: CustomerConversation[];
  others: CustomerLive["others"];
  own: Partial<Record<LiveList, LiveOwnChange<Entry>>>;
}

/** The Studio's message to the file: the other members' cursors, all of them. */
export interface LiveCursors {
  type: typeof LIVE_MESSAGE;
  kind: "cursors";
  cursors: LiveCursor[];
}

/** A message of the file to the Studio: an image it shows, an older version picked, one list of the member's words, whole, as it changed, that it is ready for the other members' words and cursors, or where the member points. */
export type LiveRequest =
  | { type: typeof LIVE_MESSAGE; kind: "image"; key: string }
  | { type: typeof LIVE_MESSAGE; kind: "version"; number: number }
  | {
      type: typeof LIVE_MESSAGE;
      kind: "save";
      list: LiveList;
      entries: JsonValue[];
    }
  | { type: typeof LIVE_MESSAGE; kind: "ready" }
  | { type: typeof LIVE_MESSAGE; kind: "cursor"; place: LivePlace };

/** The Studio's answer to the file: what an older version it asked for shows. */
export interface LiveVersion {
  type: typeof LIVE_MESSAGE;
  kind: "version";
  number: number;
  view: CustomerVersionView;
}

/** The Studio's answer to the file: the data URL of an image it asked for. */
export interface LiveImage {
  type: typeof LIVE_MESSAGE;
  kind: "image";
  key: string;
  url: string;
}

const isLiveList = (value: JsonValue | undefined): value is LiveList =>
  value === "comments" || value === "answers" || value === "questions";

/** The request `data` holds, or undefined when it is none. */
export function parseLiveRequest(data: JsonValue): LiveRequest | undefined {
  if (!isObjectValue(data)) return undefined;
  if (data.type !== LIVE_MESSAGE) return undefined;
  if (data.kind === "image" && isString(data.key)) {
    return { type: LIVE_MESSAGE, kind: "image", key: data.key };
  }
  if (
    data.kind === "version" &&
    isNumber(data.number) &&
    Number.isSafeInteger(data.number) &&
    data.number > 0
  ) {
    return { type: LIVE_MESSAGE, kind: "version", number: data.number };
  }
  if (data.kind === "save" && isLiveList(data.list)) {
    const { entries } = data;
    if (!Array.isArray(entries)) return undefined;
    return { type: LIVE_MESSAGE, kind: "save", list: data.list, entries };
  }
  if (data.kind === "ready") return { type: LIVE_MESSAGE, kind: "ready" };
  const place = data.kind === "cursor" ? parsePlace(data.place) : undefined;
  return place && { type: LIVE_MESSAGE, kind: "cursor", place };
}

/** The most a page's side runs, in the pixels of the desktop width, as a comment's place takes it. */
const MAX_PAGE_SIDE = 100_000;

const isSide = (value: JsonValue | undefined): value is number =>
  isNumber(value) && value >= 0 && value <= MAX_PAGE_SIDE;

/** The place `data` holds: a version and a page with its x and y, or the version alone. */
function parsePlace(data: JsonValue | undefined): LivePlace | undefined {
  if (!isObjectValue(data)) return undefined;
  const { version, page, x, y } = data;
  if (!isNumber(version) || !Number.isSafeInteger(version) || version < 1) {
    return undefined;
  }
  if (page === undefined && x === undefined && y === undefined) {
    return { version };
  }
  return isString(page) && isSide(x) && isSide(y)
    ? { version, page, x, y }
    : undefined;
}

const OUTCOMES = new Set<JsonValue>(MOCKUP_REPLY_OUTCOMES);

const isOutcome = (value: JsonValue): value is MockupReplyOutcome =>
  OUTCOMES.has(value);

/** The message `data` holds, as a conversation of the file holds it. */
function parseMessage(data: JsonValue): CustomerMessage | undefined {
  if (!isObjectValue(data) || !isString(data.text)) return undefined;
  const { from, text, outcome } = data;
  if (from !== "customer" && from !== "team") return undefined;
  return {
    from,
    text,
    ...(outcome !== undefined && isOutcome(outcome) && { outcome }),
  };
}

/** The conversation `data` holds, as the file holds it, or undefined when its id or a message does not read. */
export function parseConversation(
  data: JsonValue,
): CustomerConversation | undefined {
  if (!isObjectValue(data) || !isString(data.id)) return undefined;
  const { id, page, version, status } = data;
  const messages = listOf(data.messages).map(parseMessage);
  if (messages.length === 0 || messages.some((entry) => !entry)) {
    return undefined;
  }
  return {
    id,
    messages: messages.filter((entry) => entry !== undefined),
    ...(isString(page) && { page }),
    ...(isNumber(version) && { version }),
    ...((status === "open" || status === "resolved") && { status }),
  };
}

const withAuthor = <Entry>(
  data: JsonValue,
  parse: (entry: JsonValue) => Entry | undefined,
): Array<Entry & { author: string }> => {
  if (!isObjectValue(data) || !isString(data.author)) return [];
  const entry = parse(data);
  return entry ? [{ ...entry, author: data.author }] : [];
};

const listOf = (value: JsonValue | undefined): JsonValue[] =>
  Array.isArray(value) ? value : [];

/** What the members wrote that `data` brings, or undefined when it is none; an entry that does not read is left out. */
export function parseLiveFeedback(data: JsonValue): LiveFeedback | undefined {
  if (!isObjectValue(data) || data.type !== LIVE_MESSAGE) return undefined;
  const { kind, others, own } = data;
  if (kind !== "feedback" || !isObjectValue(others) || !isObjectValue(own)) {
    return undefined;
  }
  return {
    type: LIVE_MESSAGE,
    kind,
    conversations: listOf(data.conversations).flatMap(
      (entry) => parseConversation(entry) ?? [],
    ),
    others: {
      comments: listOf(others.comments).flatMap((entry) =>
        withAuthor(entry, (comment) => {
          const parsed = parseComment(comment);
          const version = isObjectValue(comment) ? comment.version : undefined;
          return parsed && isNumber(version) ? { ...parsed, version } : parsed;
        }),
      ),
      replies: listOf(others.replies).flatMap((entry) =>
        withAuthor(entry, (reply) =>
          isObjectValue(reply) &&
          isString(reply.id) &&
          isString(reply.comment) &&
          isString(reply.text)
            ? { id: reply.id, comment: reply.comment, text: reply.text }
            : undefined,
        ),
      ),
      answers: listOf(others.answers).flatMap((entry) =>
        withAuthor(entry, (answer) =>
          isObjectValue(answer) &&
          isNumber(answer.question) &&
          isString(answer.text)
            ? { question: answer.question, text: answer.text }
            : undefined,
        ),
      ),
    },
    own: Object.fromEntries(
      Object.entries(own).flatMap(([list, change]) =>
        isLiveList(list) &&
        isObjectValue(change) &&
        Array.isArray(change.set) &&
        Array.isArray(change.gone)
          ? [[list, { set: change.set, gone: change.gone.filter(isString) }]]
          : [],
      ),
    ),
  };
}

/** The cursors of the list `data`; a cursor that does not read is left out. */
export function parseCursorList(data: JsonValue | undefined): LiveCursor[] {
  return listOf(data).flatMap((entry) => {
    if (!isObjectValue(entry)) return [];
    const { id, name } = entry;
    const place = parsePlace(entry);
    return place && isString(id) && isString(name)
      ? [{ ...place, id, name }]
      : [];
  });
}

/** The cursors `data` brings, or undefined when it is none. */
export function parseLiveCursors(data: JsonValue): LiveCursors | undefined {
  if (!isObjectValue(data) || data.type !== LIVE_MESSAGE) return undefined;
  if (data.kind !== "cursors") return undefined;
  return {
    type: LIVE_MESSAGE,
    kind: "cursors",
    cursors: parseCursorList(data.cursors),
  };
}

/** The image `data` brings, or undefined when it is none. */
export function parseLiveImage(data: JsonValue): LiveImage | undefined {
  if (!isObjectValue(data)) return undefined;
  const { type, kind, key, url } = data;
  return type === LIVE_MESSAGE &&
    kind === "image" &&
    isString(key) &&
    isString(url) &&
    url.startsWith("data:image/")
    ? { type: LIVE_MESSAGE, kind, key, url }
    : undefined;
}

/** The older version `data` brings, or undefined when it is none or any part of its view does not read. */
export function parseLiveVersion(data: JsonValue): LiveVersion | undefined {
  if (!isObjectValue(data)) return undefined;
  const { type, kind, number } = data;
  if (type !== LIVE_MESSAGE || kind !== "version" || !isNumber(number)) {
    return undefined;
  }
  const view = parseVersionView(data.view);
  return view && { type, kind, number, view };
}
