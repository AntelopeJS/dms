import { rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { exists, workspaceIdSchema } from "./annotations-file";
import { mockupDirectory } from "./files";
import { freshId } from "./history-lineage";
import type { MockupName } from "./model";
import { isHeldOutsideSpec } from "./slug";
import { readSpecFile, withSpecLock } from "./source";
import {
  highestNumber,
  type MockupQuestion,
  type QuestionAnswer,
  type QuestionAuthor,
  type QuestionLink,
  questionLinkSchema,
  type QuestionsRead,
  questionsDirectory,
  readQuestions,
  type StoredQuestion,
  writeQuestion,
} from "./questions-file";

const MAX_QUESTION = 1000;
const MAX_DETAIL = 4000;
const MAX_NAME = 120;
const MAX_ANSWER = 8000;
/** The most answers one import brings back: those of a customer's mail, or every answer of every workspace of the staging. */
const MAX_IMPORT = 5000;

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max);

/** A new question: what to ask, a detail that helps answer it, who must answer, the topic it belongs to, and the page or flow it is about. */
export const questionDraftSchema = z
  .object({
    text: text(MAX_QUESTION),
    detail: optionalText(MAX_DETAIL).optional(),
    addressee: optionalText(MAX_NAME).optional(),
    topic: optionalText(MAX_NAME).optional(),
    link: questionLinkSchema.optional(),
  })
  .strict();
export type QuestionDraft = z.infer<typeof questionDraftSchema>;

/**
 * What an update changes of a question: its fields (`null` or `""` takes
 * an optional one out), the answer the user writes down for the customer,
 * and its status: `open` agrees to a draft or asks an answered question
 * again, `answered` says the mockup follows its last answer.
 */
export const questionPatchSchema = z
  .object({
    text: text(MAX_QUESTION).optional(),
    detail: optionalText(MAX_DETAIL).nullable().optional(),
    addressee: optionalText(MAX_NAME).nullable().optional(),
    topic: optionalText(MAX_NAME).nullable().optional(),
    link: questionLinkSchema.nullable().optional(),
    answer: text(MAX_ANSWER).optional(),
    status: z.enum(["open", "answered"]).optional(),
  })
  .strict();
export type QuestionPatch = z.infer<typeof questionPatchSchema>;

/**
 * Why a change was refused: an answer to a draft, which never reached the
 * customer; a change only the team makes, which the AI asked for (rewording
 * a question the user agreed to or taking its link out, agreeing to a draft,
 * asking a question again, writing an answer down); a status the question cannot move to from
 * where it stands.
 */
export type QuestionRefusal = "draft_answer" | "team_only" | "status";

export type QuestionChange =
  | { kind: "saved"; question: MockupQuestion }
  | { kind: "no_mockup" }
  | { kind: "no_question" }
  | { kind: "refused"; reason: QuestionRefusal };

/** The questions of a mockup as served: every one that reads, and the files that do not. */
export type QuestionList = Pick<QuestionsRead, "questions" | "unreadable">;

/**
 * Runs `run` on the questions of `name` under the lock of its spec, so no
 * rename or removal of the mockup runs between the read and the write, or
 * answers `no_mockup` when it has no folder. It first writes down each
 * number a merged question shows, so a question added now never moves it.
 */
async function locked<Result>(
  mockupsDir: string,
  name: MockupName,
  run: (read: QuestionsRead) => Promise<Result>,
): Promise<Result | { kind: "no_mockup" }> {
  return withSpecLock(mockupsDir, name, async () => {
    if (!(await exists(mockupDirectory(mockupsDir, name)))) {
      return { kind: "no_mockup" as const };
    }
    const read = await readQuestions(questionsDirectory(mockupsDir, name));
    for (const question of read.renumbered) {
      await writeQuestion(read.folder, question);
    }
    return run(read);
  });
}

/** The questions of `name`, oldest first, or undefined when there is no such mockup. */
export async function listQuestions(
  name: MockupName,
  mockupsDir: string,
): Promise<QuestionList | undefined> {
  if (!(await exists(mockupDirectory(mockupsDir, name)))) return undefined;
  const { questions, unreadable } = await readQuestions(
    questionsDirectory(mockupsDir, name),
  );
  return { questions, unreadable };
}

/** A question as the AI reads it: its link marked `missing` when the mockup no longer has that page or flow, as after a rename or a removal. */
export type QuestionInSpec = Omit<MockupQuestion, "link"> & {
  link?: QuestionLink & { missing?: true };
};

/** The page and flow ids of a spec, read loosely: a spec that does not parse names none. */
const targetsSchema = z
  .object({
    pages: z.array(z.object({ id: z.string() })).catch([]),
    flows: z.array(z.object({ id: z.string() })).catch([]),
  })
  .catch({ pages: [], flows: [] });

/** Whether `link` names a page or flow the spec `text` holds, or a page the mockup draws without holding it. */
function linksTo(text: string): (link: QuestionLink) => boolean {
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    return () => true;
  }
  const { pages, flows } = targetsSchema.parse(read);
  const pageIds = new Set(pages.map(({ id }) => id));
  const flowIds = new Set(flows.map(({ id }) => id));
  return (link) =>
    "page" in link
      ? pageIds.has(link.page) || isHeldOutsideSpec(link.page)
      : flowIds.has(link.flow);
}

/** The questions of `name` as the AI reads them, or undefined when there is no such mockup. */
export async function listQuestionsInSpec(
  name: MockupName,
  mockupsDir: string,
): Promise<{ questions: QuestionInSpec[]; unreadable: string[] } | undefined> {
  const list = await listQuestions(name, mockupsDir);
  if (!list) return undefined;
  const spec = await readSpecFile(mockupsDir, name);
  if (spec.kind !== "text") return list;
  const isThere = linksTo(spec.text);
  return {
    ...list,
    questions: list.questions.map((question) =>
      question.link && !isThere(question.link)
        ? { ...question, link: { ...question.link, missing: true } }
        : question,
    ),
  };
}

/** Adds `draft` to the questions of `name` under the next number: to answer when the team writes it, a draft when the AI does. */
export function createQuestion(
  name: MockupName,
  draft: QuestionDraft,
  by: QuestionAuthor,
  mockupsDir: string,
  now = new Date(),
): Promise<QuestionChange> {
  return locked(mockupsDir, name, async (read) => {
    const question = withFields(
      {
        id: freshId(read.taken, now),
        number: String(highestNumber(read.questions.map(numberOf)) + 1),
        text: draft.text,
        status: by === "ai" ? "draft" : "open",
        by,
        createdAt: now.toISOString(),
      },
      draft,
    );
    await writeQuestion(read.folder, question);
    return { kind: "saved", question };
  });
}

function numberOf({ number }: MockupQuestion): string {
  return number;
}

const OPTIONAL_FIELDS = ["detail", "addressee", "topic", "link"] as const;

/** `question` with each optional field `fields` names set, or taken out when it is `null` or empty. */
function withFields(
  question: StoredQuestion,
  fields: Pick<QuestionPatch, (typeof OPTIONAL_FIELDS)[number]>,
): StoredQuestion {
  const next: StoredQuestion = { ...question };
  for (const field of OPTIONAL_FIELDS) {
    const value = fields[field];
    if (value === undefined) continue;
    if (value) Object.assign(next, { [field]: value });
    else delete next[field];
  }
  return next;
}

/** Whether a question that stands at `from` moves to `to`: a draft is agreed to, an answer is processed, a question answered or to process is asked again. */
function canMove(
  from: StoredQuestion["status"],
  to: NonNullable<QuestionPatch["status"]>,
): boolean {
  if (to === "answered") return from === "to_process";
  return from !== "open";
}

/** `question` changed as `patch` says by `by`, or why it cannot be. */
function patched(
  question: StoredQuestion,
  patch: QuestionPatch,
  by: QuestionAuthor,
  now: string,
): StoredQuestion | { refused: QuestionRefusal } {
  const isDraft = question.status === "draft";
  const rewords = [patch.text, patch.detail, patch.addressee, patch.topic].some(
    (value) => value !== undefined,
  );
  const isTeamOnly =
    ((rewords || patch.link === null) && !isDraft) ||
    patch.answer !== undefined ||
    patch.status === "open";
  if (by === "ai" && isTeamOnly) return { refused: "team_only" };
  let next = withFields(
    { ...question, text: patch.text ?? question.text },
    patch,
  );
  const isReworded =
    next.text !== question.text || next.detail !== question.detail;
  if (isReworded && !isDraft) next.changedAt = now;
  if (patch.answer !== undefined) {
    if (isDraft) return { refused: "draft_answer" };
    const { answeredAt: _done, ...open } = next;
    next = {
      ...open,
      status: "to_process",
      answers: [
        ...(next.answers ?? []),
        { text: patch.answer, by: "team", at: now, question: next.text },
      ],
    };
  }
  const status = patch.status;
  if (status === undefined || status === next.status) return next;
  if (!canMove(next.status, status)) return { refused: "status" };
  const { answeredAt: _done, ...rest } = next;
  return status === "answered"
    ? { ...rest, status, answeredAt: now }
    : { ...rest, status };
}

/** Changes the question `id` of `name` as `patch` says, for `by`: the AI rewords only its drafts, and only the team agrees to one or writes an answer down. */
export function updateQuestion(
  name: MockupName,
  id: number,
  patch: QuestionPatch,
  by: QuestionAuthor,
  mockupsDir: string,
): Promise<QuestionChange> {
  return locked(mockupsDir, name, async (read) => {
    const question = read.questions.find((entry) => entry.id === id);
    if (!question) return { kind: "no_question" };
    const next = patched(question, patch, by, new Date().toISOString());
    if ("refused" in next) return { kind: "refused", reason: next.refused };
    await writeQuestion(read.folder, next);
    return { kind: "saved", question: next };
  });
}

/** Removes the question `id` of `name`, when it has one that reads. */
export function deleteQuestion(
  name: MockupName,
  id: number,
  mockupsDir: string,
): Promise<{ kind: "deleted" | "no_question" | "no_mockup" }> {
  return locked(mockupsDir, name, async (read) => {
    if (!read.questions.some((entry) => entry.id === id)) {
      return { kind: "no_question" as const };
    }
    await rm(join(read.folder, `${id}.json`), { force: true });
    return { kind: "deleted" as const };
  });
}

/**
 * Marks sent, at `at`, the questions of `name` among `ids` that a customer
 * file the browser saved holds. Each keeps the number it shows, written down:
 * the customer answers by it, and a question sent keeps its number over a
 * merged one. A draft never leaves in a file and stays unmarked. Answers the
 * ids marked, or undefined when there is no such mockup.
 */
export async function stampSentQuestions(
  name: MockupName,
  ids: ReadonlySet<number>,
  at: Date,
  mockupsDir: string,
): Promise<number[] | undefined> {
  const stamped = await locked(mockupsDir, name, async (read) => {
    const sent: number[] = [];
    for (const question of read.questions) {
      if (!ids.has(question.id) || question.status === "draft") continue;
      await writeQuestion(read.folder, {
        ...question,
        sentAt: at.toISOString(),
      });
      sent.push(question.id);
    }
    return { kind: "stamped" as const, sent };
  });
  return stamped.kind === "stamped" ? stamped.sent : undefined;
}

/** A customer's answer to the question `question`, by its id, and when they last changed it on their clock: a mail sent before carries an older one. An answer fetched from the staging carries the `id` the staging gave its author's answer and the `workspace` they belong to. */
const customerAnswerSchema = z
  .object({
    question: z.number().int().positive(),
    text: text(MAX_ANSWER),
    at: z.iso.datetime({ offset: true }),
    id: z.string().min(1).max(200).optional(),
    workspace: workspaceIdSchema.optional(),
  })
  .strict();

/** What the Studio posts to bring a customer's answers to its questions back, from their mail or from the staging. */
export const questionAnswersImportSchema = z
  .object({ answers: z.array(customerAnswerSchema).min(1).max(MAX_IMPORT) })
  .strict();
export type QuestionAnswersImport = z.infer<typeof questionAnswersImportSchema>;

/** What became of each answer of an import, by the id of its question: added, known already or older than one known, or on a question the mockup no longer has or never sent. */
export interface ImportedQuestionAnswers {
  answered: number[];
  unchanged: number[];
  missing: number[];
}

/**
 * Adds each answer of a customer to its question, found by its id, never by
 * its number alone, and moves the question to process. An answer the
 * question holds already, or one written before the newest it holds from the
 * same author, changes nothing, so a second import or an older mail pasted
 * last adds none. A newer one replaces that author's answer the team has not
 * processed yet, as they changed it, so mails come in in any order. The
 * author is the customer of a file, or on the staging the member whose
 * answer the staging names by `id`. A draft takes none, as no file holds one.
 */
export async function importQuestionAnswers(
  name: MockupName,
  { answers }: QuestionAnswersImport,
  mockupsDir: string,
): Promise<ImportedQuestionAnswers | undefined> {
  const imported = await locked(mockupsDir, name, async (read) => {
    const outcome: ImportedQuestionAnswers = {
      answered: [],
      unchanged: [],
      missing: [],
    };
    const byId = new Map(read.questions.map((entry) => [entry.id, entry]));
    for (const given of answers) {
      const { question: id, text: answer, at } = given;
      const question = byId.get(id);
      if (!question || question.status === "draft") {
        outcome.missing.push(id);
        continue;
      }
      const kept = question.answers ?? [];
      const isTheirs = ({ by, id: from, workspace }: QuestionAnswer) =>
        by === "customer" && from === given.id && workspace === given.workspace;
      const isKnown = kept.some(
        (entry) =>
          isTheirs(entry) &&
          entry.writtenAt !== undefined &&
          Date.parse(entry.writtenAt) >= Date.parse(at),
      );
      if (isKnown) {
        outcome.unchanged.push(id);
        continue;
      }
      const { answeredAt: _done, ...open } = question;
      const previous = kept.findLastIndex(isTheirs);
      const earlier: QuestionAnswer | undefined = kept[previous];
      const isCorrection =
        question.status === "to_process" &&
        earlier?.writtenAt !== undefined &&
        earlier.question === question.text &&
        kept.slice(previous + 1).every(({ by }) => by === "customer");
      const next: StoredQuestion = {
        ...open,
        status: "to_process",
        answers: [
          ...kept.filter((_, index) => !isCorrection || index !== previous),
          {
            text: answer,
            by: "customer",
            at: new Date().toISOString(),
            writtenAt: at,
            question: question.text,
            ...(given.id !== undefined && { id: given.id }),
            ...(given.workspace !== undefined && {
              workspace: given.workspace,
            }),
          },
        ],
      };
      await writeQuestion(read.folder, next);
      byId.set(id, next);
      outcome.answered.push(id);
    }
    return { kind: "imported" as const, outcome };
  });
  return imported.kind === "imported" ? imported.outcome : undefined;
}
