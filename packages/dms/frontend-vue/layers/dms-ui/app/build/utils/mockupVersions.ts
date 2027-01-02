import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { mockupEndpoint, parseMockupState, type MockupState } from "./mockup";
import { parseAnnotations, type MockupAnnotation } from "./mockupAnnotations";
import { isRecord } from "./recordGuards";

/** Who wrote a version of a mockup: the AI's tools, this viewer, or an edit of the file. */
export type MockupVersionAuthor = "ai" | "you" | "disk";

/** How many pages a version added, changed and removed against the version before it. */
export interface MockupVersionPageCounts {
  added: number;
  changed: number;
  removed: number;
}

/** One phrase of a version's summary as words any viewer puts in its own language: what kind of change, and the values it names. */
export interface SummaryPhrase {
  kind: string;
  values?: Record<string, string | number>;
}

/** A version as the history lists it. */
export interface MockupVersionSummary {
  seq: number;
  /** When it was last written, ISO 8601. */
  at: string;
  by: MockupVersionAuthor;
  /** The summary in English, as the AI tools and an older viewer read it. */
  summary: string;
  /** The summary as phrases to word in the viewer's language; absent for a version recorded without them. */
  phrases?: SummaryPhrase[];
  /** Absent for a version recorded before counts were kept, and for a mockup's first. */
  pages?: MockupVersionPageCounts;
  /** The version it was made from; absent for the oldest version kept. */
  parent?: number;
}

/** The design version a mockup version was made with, and where that version stands now. */
export interface MockupVersionDesign {
  /** The design system the mockup drew with. */
  system: string;
  /** The version of that system the mockup version recorded. */
  seq: number;
  /** Whether that version is still the system's newest: the mockup then draws with the design as it is. */
  current: boolean;
  /** Whether the system is the platform's, the one the real dashboard draws. */
  platform: boolean;
}

/** How a customer received a version: the PDF export of an earlier DMS, which a history still holds, or the file exported for a customer. */
export type MockupSentVia = "pdf" | "customer-file";

/** One time a version was sent to a customer, with the image of each page sent, by page id, named by the digest of its bytes. */
export interface MockupVersionSending {
  /** When it was sent, ISO 8601. */
  at: string;
  via: MockupSentVia;
  /** The space the customer file held; absent when it held every space. */
  space?: string;
  /** The image of each page sent, by page id: its PNG in a sending made before the pages were drawn ahead, else the thumbnail of its picture, by digest. */
  pages: Record<string, string>;
  /** The picture of each page sent, by page id, its images by digest; absent from a sending made before the pages were drawn ahead. */
  pictures?: Record<string, MockupSentPicture>;
}

/** The picture of a page drawn ahead, as an export answers it and a sending keeps it: its two images, by digest, and the height the diagram draws it at. */
export interface MockupSentPicture {
  thumbnail: string;
  full: string;
  height: number;
}

function isSentPicture(value: unknown): value is MockupSentPicture {
  return (
    isRecord(value) &&
    isString(value.thumbnail) &&
    isString(value.full) &&
    isNumber(value.height)
  );
}

/** A version as the history lists it, with how many comments were pinned on it, resolved ones included. */
export interface MockupVersionListEntry extends MockupVersionSummary {
  comments: number;
  /** The design version it recorded; absent for a version recorded before designs were kept. */
  design?: MockupVersionDesign;
  /** Each time it was sent to a customer, oldest first; absent for a version never sent. */
  sent?: MockupVersionSending[];
}

/**
 * A version with how it draws, and the comments pinned on it, each located in
 * that version's spec: what the canvas shows while it is previewed.
 */
export interface MockupVersion extends MockupVersionSummary {
  state: MockupState;
  annotations: MockupAnnotation[];
  /** The design version it recorded; absent for a version recorded before designs were kept. */
  design?: MockupVersionDesign;
}

/** The path of a mockup's history, `suffix` included (`/3`, `/3/restore`). */
export function mockupHistoryEndpoint(name: string, suffix = ""): string {
  return mockupEndpoint(name, `/history${suffix}`);
}

/** The URL of the image of a page a version was sent with. `baseURL` is the API's own, which the session cookie authenticates an image request on. */
export function mockupSentImageUrl(
  baseURL: string | undefined,
  name: string,
  digest: string,
): string {
  const origin = baseURL?.replace(/\/+$/, "") ?? "";
  return `${origin}${mockupHistoryEndpoint(name, `/images/${digest}`)}`;
}

function isAuthor(value: unknown): value is MockupVersionAuthor {
  return value === "ai" || value === "you" || value === "disk";
}

function isPageCounts(
  value: Parameters<typeof isRecord>[0],
): value is MockupVersionPageCounts {
  return (
    isRecord(value) &&
    isNumber(value.added) &&
    isNumber(value.changed) &&
    isNumber(value.removed)
  );
}

function isDesign(
  value: Parameters<typeof isRecord>[0],
): value is MockupVersionDesign {
  return (
    isRecord(value) &&
    isString(value.system) &&
    isNumber(value.seq) &&
    typeof value.current === "boolean" &&
    typeof value.platform === "boolean"
  );
}

function isPhrase(value: unknown): value is SummaryPhrase {
  if (!isRecord(value) || !isString(value.kind)) return false;
  const { values } = value;
  return (
    values === undefined ||
    (isRecord(values) &&
      Object.values(values).every((each) => isString(each) || isNumber(each)))
  );
}

function isSummary(
  value: Parameters<typeof isRecord>[0],
): value is MockupVersionSummary {
  return (
    isRecord(value) &&
    isNumber(value.seq) &&
    isString(value.at) &&
    isAuthor(value.by) &&
    isString(value.summary) &&
    (value.phrases === undefined ||
      (Array.isArray(value.phrases) && value.phrases.every(isPhrase))) &&
    (value.pages === undefined || isPageCounts(value.pages)) &&
    (value.parent === undefined || isNumber(value.parent))
  );
}

function isSending(value: unknown): value is MockupVersionSending {
  return (
    isRecord(value) &&
    isString(value.at) &&
    (value.via === "pdf" || value.via === "customer-file") &&
    (value.space === undefined || isString(value.space)) &&
    isRecord(value.pages) &&
    Object.values(value.pages).every(isString) &&
    (value.pictures === undefined ||
      (isRecord(value.pictures) &&
        Object.values(value.pictures).every(isSentPicture)))
  );
}

function isListEntry(
  value: Parameters<typeof isRecord>[0],
): value is MockupVersionListEntry {
  return (
    isRecord(value) &&
    isSummary(value) &&
    isNumber(value.comments) &&
    (value.design === undefined || isDesign(value.design)) &&
    (value.sent === undefined ||
      (Array.isArray(value.sent) && value.sent.every(isSending)))
  );
}

/** The versions of a `{ versions }` answer, newest first, or undefined when it is not one. */
export function parseVersionList(
  value: Parameters<typeof isRecord>[0],
): MockupVersionListEntry[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.versions)) return undefined;
  return value.versions.every(isListEntry) ? value.versions : undefined;
}

/** The version a `GET .../history/:seq` answers, or undefined when the answer is not one. */
export function parseVersion(
  value: Parameters<typeof isRecord>[0],
): MockupVersion | undefined {
  if (!isRecord(value) || !isSummary(value)) return undefined;
  const state = parseMockupState(value.state);
  const annotations = parseAnnotations(value);
  if (!state || !annotations) return undefined;
  const { seq, at, by, summary, phrases, pages, design } = value;
  if (design !== undefined && !isDesign(design)) return undefined;
  return { seq, at, by, summary, phrases, pages, state, annotations, design };
}

/** What a restore answers: it landed, or the issue that refused it. */
export type MockupRestoreAnswer = { ok: true } | { ok: false; message: string };

/** The answer of `POST .../restore`, or undefined when it is not one. */
export function parseRestore(
  value: Parameters<typeof isRecord>[0],
): MockupRestoreAnswer | undefined {
  if (!isRecord(value)) return undefined;
  if (value.ok === true) return { ok: true };
  const errors: unknown[] = Array.isArray(value.errors) ? value.errors : [];
  const first = errors[0];
  if (value.ok !== false || !isRecord(first)) return undefined;
  const { path, message } = first;
  return isString(path) && isString(message)
    ? { ok: false, message: path ? `${path}: ${message}` : message }
    : undefined;
}

/** The answer of `DELETE .../history/:seq`: whether the version is gone. */
export function parseDeletion(
  value: Parameters<typeof isRecord>[0],
): boolean | undefined {
  if (!isRecord(value)) return undefined;
  return value.ok === true ? true : value.ok === false ? false : undefined;
}

/** The key that names the newest version as written: it changes when a write folds into it. */
export function headKey(
  versions: readonly MockupVersionSummary[],
): string | undefined {
  const [head] = versions;
  return head && `${head.seq}@${head.at}`;
}
