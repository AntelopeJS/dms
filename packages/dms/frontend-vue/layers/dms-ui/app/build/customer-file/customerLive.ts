import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isObjectValue } from "../utils/json";
import type {
  CustomerAnswer,
  CustomerComment,
  CustomerQuestionAnswer,
} from "./customerComments";
import type { CustomerVersionView } from "./customerFile";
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

/** A message of the file to the Studio: an image it shows, an older version picked, or one list of the member's words, whole, as it changed. */
export type LiveRequest =
  | { type: typeof LIVE_MESSAGE; kind: "image"; key: string }
  | { type: typeof LIVE_MESSAGE; kind: "version"; number: number }
  | {
      type: typeof LIVE_MESSAGE;
      kind: "save";
      list: LiveList;
      entries: JsonValue[];
    };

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
  return undefined;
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
