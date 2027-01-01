import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { mockupDirectory, writeAtomically } from "./files";
import { HistoryFolders } from "./history-folder";
import type { MockupName } from "./model";
import { pageIdSchema, pageRefSchema } from "./slug";

/** The folder of a mockup that keeps its questions, one file each, beside its spec, so they are committed with it and two branches never add to the same file. */
export const QUESTIONS_FOLDER = "questions";

const JSON_INDENT = 2;

/**
 * Where a question stands: `draft` (written by the AI, waiting for the
 * user's yes, never sent to a customer), `open` (to answer), `to_process`
 * (an answer came and the mockup does not follow it yet) and `answered`
 * (the mockup follows its last answer).
 */
export const questionStatusSchema = z.enum([
  "draft",
  "open",
  "to_process",
  "answered",
]);
export type QuestionStatus = z.infer<typeof questionStatusSchema>;

/** The number a question shows, which the customer answers by: digits, or a few letters then digits, as `R4` in a list kept by hand. */
export const questionNumberSchema = z.string().regex(/^[A-Za-z]{0,3}\d{1,6}$/);

/** The page or the flow of the mockup a question is about, by its id. */
export const questionLinkSchema = z.union([
  z.object({ page: pageRefSchema }).strict(),
  z.object({ flow: pageIdSchema }).strict(),
]);
export type QuestionLink = z.infer<typeof questionLinkSchema>;

/** Who wrote a question: the team in the Studio, or the AI. */
const questionAuthorSchema = z.enum(["team", "ai"]);
export type QuestionAuthor = z.infer<typeof questionAuthorSchema>;

/**
 * One answer to a question. `at` is when the team got it; `writtenAt`, on
 * an answer from a customer file, when the customer last changed it on
 * their clock. `question` is the question as it read then, so a question
 * asked again in other words keeps what each answer answered. An answer
 * fetched from the staging carries the `id` the staging gave the member's
 * answer and the `workspace` they belong to, which alone reads it there.
 */
const answerSchema = z
  .object({
    text: z.string(),
    by: z.enum(["customer", "team"]),
    at: z.string(),
    writtenAt: z.string().optional(),
    question: z.string(),
    id: z.string().optional(),
    workspace: z.string().optional(),
  })
  .strict();
export type QuestionAnswer = z.infer<typeof answerSchema>;

/**
 * A question as its file holds it. `id` names the file: the time it was
 * first written, in milliseconds, so two branches never write the same file.
 * `number` is the one it was given; two branches may give the same one.
 * `changedAt` is when its text or detail last changed after the user agreed
 * to it, `sentAt` when it last left in a customer file, `answeredAt` when
 * the mockup was said to follow its last answer.
 */
const storedSchema = z
  .object({
    id: z.number().int().positive(),
    number: questionNumberSchema,
    text: z.string().min(1),
    detail: z.string().optional(),
    addressee: z.string().optional(),
    topic: z.string().optional(),
    link: questionLinkSchema.optional(),
    status: questionStatusSchema,
    by: questionAuthorSchema,
    createdAt: z.string(),
    changedAt: z.string().optional(),
    sentAt: z.string().optional(),
    answers: z.array(answerSchema).optional(),
    answeredAt: z.string().optional(),
  })
  .strict();
export type StoredQuestion = z.infer<typeof storedSchema>;

/** A question as the Studio and the AI read it: `number` is the one it shows, its own unless an older question holds it. */
export type MockupQuestion = StoredQuestion;

/** The questions of a mockup as its folder holds them now. */
export interface QuestionsRead {
  folder: string;
  /** Every question that reads, oldest first, each with the number it shows. */
  questions: MockupQuestion[];
  /** The files of the folder this DMS cannot read, as one a newer DMS wrote: never rewritten, and reported so none is silently lost. */
  unreadable: string[];
  /** Every id a file of the folder takes, read or not. */
  taken: ReadonlySet<number>;
  /** The questions that show a number their file does not hold yet, which the next write of the folder writes down, so the number shown never changes. */
  renumbered: MockupQuestion[];
}

const questionFolders = new HistoryFolders(storedSchema);

/** Where the questions of `name` live: `questions/` in its folder. */
export function questionsDirectory(
  mockupsDir: string,
  name: MockupName,
): string {
  return join(mockupDirectory(mockupsDir, name), QUESTIONS_FOLDER);
}

const PLAIN_NUMBER = /^\d+$/;

/** The highest plain number among `numbers`, 0 when there is none: a new question takes one more. */
export function highestNumber(numbers: Iterable<string>): number {
  let highest = 0;
  for (const number of numbers) {
    if (PLAIN_NUMBER.test(number)) highest = Math.max(highest, Number(number));
  }
  return highest;
}

/**
 * `questions` with the number each shows. Of the questions that hold one
 * number, as two branches merged may, a question sent to a customer keeps
 * it, since the customer answers by it, else the oldest; each other one shows
 * the next free number. No two questions show one number.
 */
function withShownNumbers(questions: StoredQuestion[]) {
  const oldestFirst = [...questions].sort((left, right) => left.id - right.id);
  const taken = new Set<string>();
  const clashing = new Set<number>();
  const sentFirst = [
    ...oldestFirst.filter(({ sentAt }) => sentAt !== undefined),
    ...oldestFirst.filter(({ sentAt }) => sentAt === undefined),
  ];
  for (const question of sentFirst) {
    if (taken.has(question.number)) clashing.add(question.id);
    else taken.add(question.number);
  }
  let next = highestNumber(taken) + 1;
  const renumbered: MockupQuestion[] = [];
  const shown = oldestFirst.map((question) => {
    if (!clashing.has(question.id)) return question;
    while (taken.has(String(next))) next += 1;
    const number = String(next);
    taken.add(number);
    const moved = { ...question, number };
    renumbered.push(moved);
    return moved;
  });
  return { questions: shown, renumbered };
}

/** The questions `folder` holds now, each file read again only when it changed. */
export async function readQuestions(folder: string): Promise<QuestionsRead> {
  const files = await questionFolders.files(folder);
  const stored: StoredQuestion[] = [];
  const unreadable: string[] = [];
  for (const [id, { value }] of files) {
    if (value) stored.push(value);
    else unreadable.push(`${id}.json`);
  }
  return {
    folder,
    ...withShownNumbers(stored),
    unreadable: unreadable.sort(),
    taken: new Set(files.keys()),
  };
}

/** Writes `question` as its file in `folder`, laid out one field per line so git merges two changes of different fields. */
export async function writeQuestion(
  folder: string,
  question: StoredQuestion,
): Promise<void> {
  await mkdir(folder, { recursive: true });
  await writeAtomically(
    join(folder, `${question.id}.json`),
    `${JSON.stringify(question, null, JSON_INDENT)}\n`,
  );
}
