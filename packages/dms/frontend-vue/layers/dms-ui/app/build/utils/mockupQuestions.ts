import type { isObject } from "../../../../dms-core/app/utils/type-check";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalList, isOptionalString, isRecord } from "./recordGuards";

/** The event a mockup's stream sends its questions on, after each change of them. */
export const MOCKUP_QUESTIONS_EVENT = "questions";

/**
 * Where a question stands: `draft` (the AI wrote it, the user has not agreed
 * to it, it never reaches the customer), `open` (to answer), `to_process`
 * (an answer came that the mockup does not follow yet) and `answered`.
 */
export type MockupQuestionStatus = "draft" | "open" | "to_process" | "answered";

const STATUSES = new Set<string>(["draft", "open", "to_process", "answered"]);

/** The color of each status's badge: neutral, waiting on the customer, in progress, done. */
export const MOCKUP_QUESTION_COLORS: Record<
  MockupQuestionStatus,
  "neutral" | "warning" | "info" | "success"
> = {
  draft: "neutral",
  open: "warning",
  to_process: "info",
  answered: "success",
};

/** The page or the flow of the mockup a question is about. */
export type MockupQuestionLink = { page: string } | { flow: string };

/** One answer to a question, and the question as it read when it came. */
export interface MockupQuestionAnswer {
  text: string;
  by: "customer" | "team";
  at: string;
  writtenAt?: string;
  question: string;
}

/** A question for the customer, under the number it shows. */
export interface MockupQuestion {
  id: number;
  number: string;
  text: string;
  detail?: string;
  addressee?: string;
  topic?: string;
  link?: MockupQuestionLink;
  status: MockupQuestionStatus;
  by: "team" | "ai";
  createdAt: string;
  changedAt?: string;
  sentAt?: string;
  answers?: MockupQuestionAnswer[];
  answeredAt?: string;
}

/** The questions of a mockup, and the files of them this DMS cannot read. */
export interface MockupQuestionList {
  questions: MockupQuestion[];
  unreadable: string[];
}

/** What the Studio writes of a question: its fields, an answer for the customer, its status. */
export interface MockupQuestionPatch {
  text?: string;
  detail?: string | null;
  addressee?: string | null;
  topic?: string | null;
  link?: MockupQuestionLink | null;
  answer?: string;
  status?: "open" | "answered";
}

/** The fields of a new question. */
export type MockupQuestionDraft = Pick<MockupQuestion, "text"> &
  Partial<Pick<MockupQuestion, "detail" | "addressee" | "topic" | "link">>;

function isLink(
  value: Parameters<typeof isObject>[0],
): value is MockupQuestionLink {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && (isString(value.page) || isString(value.flow));
}

function isAnswer(
  value: Parameters<typeof isObject>[0],
): value is MockupQuestionAnswer {
  return (
    isRecord(value) &&
    isString(value.text) &&
    (value.by === "customer" || value.by === "team") &&
    isString(value.at) &&
    isOptionalString(value.writtenAt) &&
    isString(value.question)
  );
}

function isQuestion(
  value: Parameters<typeof isObject>[0],
): value is MockupQuestion {
  return (
    isRecord(value) &&
    isNumber(value.id) &&
    isString(value.number) &&
    isString(value.text) &&
    isOptionalString(value.detail) &&
    isOptionalString(value.addressee) &&
    isOptionalString(value.topic) &&
    (value.link === undefined || isLink(value.link)) &&
    isString(value.status) &&
    STATUSES.has(value.status) &&
    (value.by === "team" || value.by === "ai") &&
    isString(value.createdAt) &&
    isOptionalString(value.changedAt) &&
    isOptionalString(value.sentAt) &&
    isOptionalList(value.answers, isAnswer) &&
    isOptionalString(value.answeredAt)
  );
}

/** The question a `POST` or `PATCH` answers, or undefined when the answer is not one. */
export function parseQuestion(
  value: Parameters<typeof isObject>[0],
): MockupQuestion | undefined {
  return isQuestion(value) ? value : undefined;
}

/** The questions of a list answer or event, or undefined when it is not one. */
export function parseQuestionList(
  value: Parameters<typeof isObject>[0],
): MockupQuestionList | undefined {
  if (!isRecord(value)) return undefined;
  const { questions, unreadable } = value;
  return Array.isArray(questions) &&
    questions.every(isQuestion) &&
    Array.isArray(unreadable) &&
    unreadable.every((file) => isString(file))
    ? { questions, unreadable }
    : undefined;
}

/** What the Questions tab shows: the questions to answer (drafts first), those to process, or those answered. */
export type MockupQuestionTab = "open" | "to_process" | "answered";

export const MOCKUP_QUESTION_TABS: readonly MockupQuestionTab[] = [
  "open",
  "to_process",
  "answered",
];

/** The tab a question is listed on: a draft with the questions to answer. */
export function tabOf({ status }: MockupQuestion): MockupQuestionTab {
  return status === "draft" ? "open" : status;
}

/** One addressee's questions, in the order the tab lists them. */
export interface MockupQuestionGroup {
  /** Who must answer, none for the questions no one was named for. */
  addressee?: string;
  questions: MockupQuestion[];
}

/** Whether `question` reads `search`, in its number, its texts or its answers, case and accents aside. */
function reads(question: MockupQuestion, search: string): boolean {
  const fold = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const wanted = fold(search.trim());
  if (!wanted) return true;
  return [
    question.number,
    question.text,
    question.detail,
    question.topic,
    ...(question.answers ?? []).map(({ text }) => text),
  ].some((text) => text !== undefined && fold(text).includes(wanted));
}

/** How many questions each tab lists. */
export function countByTab(
  questions: readonly MockupQuestion[],
): Record<MockupQuestionTab, number> {
  const counted = { open: 0, to_process: 0, answered: 0 };
  for (const question of questions) counted[tabOf(question)] += 1;
  return counted;
}

/**
 * The questions of `tab` that read `search` and are for `addressee` when one
 * is chosen, grouped by addressee in the order each first appears; drafts
 * first within each group, then by creation.
 */
export function groupQuestions(
  questions: readonly MockupQuestion[],
  tab: MockupQuestionTab,
  search: string,
  addressee: string | undefined,
): MockupQuestionGroup[] {
  const groups = new Map<string | undefined, MockupQuestion[]>();
  const shown = questions
    .filter(
      (question) =>
        tabOf(question) === tab &&
        (addressee === undefined || question.addressee === addressee) &&
        reads(question, search),
    )
    .sort(
      (left, right) =>
        Number(right.status === "draft") - Number(left.status === "draft") ||
        left.id - right.id,
    );
  for (const question of shown) {
    const list = groups.get(question.addressee) ?? [];
    list.push(question);
    groups.set(question.addressee, list);
  }
  return [...groups].map(([name, list]) => ({
    ...(name !== undefined && { addressee: name }),
    questions: list,
  }));
}

/** Everyone a question names, in the order each first appears. */
export function addresseesOf(questions: readonly MockupQuestion[]): string[] {
  return [
    ...new Set(
      questions.flatMap(({ addressee }) => (addressee ? [addressee] : [])),
    ),
  ];
}

/** `question` merged into `list` from the answer of a `POST` or `PATCH`. */
export function upsertQuestion(
  list: readonly MockupQuestion[],
  question: MockupQuestion,
): MockupQuestion[] {
  return list.some((entry) => entry.id === question.id)
    ? list.map((entry) => (entry.id === question.id ? question : entry))
    : [...list, question];
}
