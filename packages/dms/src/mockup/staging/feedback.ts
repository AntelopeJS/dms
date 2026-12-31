import { createHash } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { z } from "zod";
import { type MockupFeedback, MockupFeedbackModel } from "../../db";
import type { MockupName } from "../model";
import type { PublishedFile } from "./published";

/** The most a comment or a reply holds, as the customer file keeps them. */
const COMMENT_MAX_LENGTH = 2000;
/** The most an answer to a question holds, as the customer file keeps it. */
const ANSWER_MAX_LENGTH = 8000;
/** The widest and longest a page is drawn, in the pixels of the desktop width. */
const MAX_PAGE_SIDE = 100_000;

/** The id a comment or a reply keeps for good, which the browser that wrote it gave it. */
export const feedbackIdSchema = z.string().regex(/^[\w-]{8,32}$/);

const coordinate = z.number().min(0).max(MAX_PAGE_SIDE);

/** What `PUT /api/studio/:name/comments/:id` takes: where the comment is pinned, and its words. */
export const commentBodySchema = z
  .object({
    page: z.string().min(1).max(200),
    x: coordinate,
    y: coordinate,
    text: z.string().trim().min(1).max(COMMENT_MAX_LENGTH),
  })
  .strict();

/** What `PUT /api/studio/:name/replies/:id` takes: the conversation it answers, and its words, none to take it back. */
export const replyBodySchema = z
  .object({
    comment: z.string().min(1).max(200),
    text: z.string().max(COMMENT_MAX_LENGTH),
  })
  .strict();

/** What `PUT /api/studio/:name/answers/:question` takes: its words, none to take it back. */
export const answerBodySchema = z
  .object({ text: z.string().max(ANSWER_MAX_LENGTH) })
  .strict();

/** A comment, reply or answer as the staging Studio reads it: by whom, and whether the caller wrote it. */
export interface FeedbackView {
  id: string;
  kind: MockupFeedback["kind"];
  text: string;
  /** When it last changed, ISO 8601. */
  at: string;
  version?: number;
  page?: string;
  x?: number;
  y?: number;
  space?: string;
  comment?: string;
  question?: number;
  /** The name of who wrote it; empty when they have none, or their account is gone. */
  author: string;
  mine: boolean;
}

/** Why a write is refused: what it names is not in the published file, or the id is another one's. */
export type FeedbackRefusal = "page" | "annotation" | "question";

type Outcome<Value> =
  | { ok: true; value: Value }
  | { ok: false; refusal: FeedbackRefusal };

function viewOf(
  row: MockupFeedback,
  me: string,
  names: ReadonlyMap<string, string>,
): FeedbackView {
  return {
    id: row._id,
    kind: row.kind,
    text: row.text,
    at: row.updatedAt.toISOString(),
    ...(row.version !== undefined && { version: row.version }),
    ...(row.page !== undefined && { page: row.page }),
    ...(row.x !== undefined && { x: row.x }),
    ...(row.y !== undefined && { y: row.y }),
    ...(row.space !== undefined && { space: row.space }),
    ...(row.comment !== undefined && { comment: row.comment }),
    ...(row.question !== undefined && { question: row.question }),
    author: (row.userId && names.get(row.userId)) ?? "",
    mine: row.userId !== "" && row.userId === me,
  };
}

/** The name of each user of `rows`, never their email. */
async function namesOf(
  rows: readonly MockupFeedback[],
): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap(({ userId }) => userId || []))];
  if (ids.length === 0) return new Map();
  const users = await GetModel(UserModel).getBy("_id", ...ids);
  return new Map(users.map((user) => [user._id, user.name]));
}

/** Every comment, reply and answer written on `name`, oldest first, as `me` reads them. */
export async function feedbackOf(
  name: MockupName,
  me: string,
): Promise<FeedbackView[]> {
  const rows = await GetModel(MockupFeedbackModel).listMockup(name);
  const names = await namesOf(rows);
  return rows.map((row) => viewOf(row, me, names));
}

/** How many comments the members wrote on `name`. */
export async function commentCount(name: MockupName): Promise<number> {
  const rows = await GetModel(MockupFeedbackModel).listMockup(name);
  return rows.filter(({ kind }) => kind === "comment").length;
}

/** The pages and states of `file`, each by its id. */
function pageIds(file: PublishedFile): Set<string> {
  return new Set(
    file.pages.flatMap(({ id, states = [] }) => [
      id,
      ...states.map((state) => state.id),
    ]),
  );
}

/** What `me` wrote on `name` under `id`, unless another member, another mockup or another kind holds that id. */
async function ownRow(
  id: string,
  name: MockupName,
  kind: MockupFeedback["kind"],
  me: string,
): Promise<{ row?: MockupFeedback; taken: boolean }> {
  const row = await GetModel(MockupFeedbackModel).get(id);
  if (!row) return { taken: false };
  const isOwn = row.mockup === name && row.kind === kind && row.userId === me;
  return isOwn ? { row, taken: false } : { taken: true };
}

/** Writes `fields` under `id` for `me`: a new row keeps the version and the space of the published file. */
async function save(
  id: string,
  existing: MockupFeedback | undefined,
  fields: Partial<MockupFeedback> & Pick<MockupFeedback, "kind" | "text">,
  { name, file, me }: { name: MockupName; file: PublishedFile; me: string },
): Promise<FeedbackView> {
  const model = GetModel(MockupFeedbackModel);
  const now = new Date();
  const changed = { ...fields, updatedAt: now };
  if (existing) {
    await model.update(id, changed);
  } else {
    try {
      await model.insert({
        _id: id,
        mockup: name,
        userId: me,
        ...(file.version !== undefined && { version: file.version }),
        ...(fields.kind === "comment" &&
          file.space !== undefined && { space: file.space.id }),
        ...changed,
        createdAt: now,
      });
    } catch (error) {
      const raced = await model.get(id);
      if (!raced) throw error;
      if (raced.userId !== me || raced.kind !== fields.kind) throw error;
      await model.update(id, changed);
    }
  }
  const row = await model.get(id);
  if (!row) throw new Error(`the feedback ${id} was not written`);
  return viewOf(row, me, await namesOf([row]));
}

/** Writes the comment `id` of `me` on a page of the published file of `name`. */
export async function writeComment(
  context: { name: MockupName; file: PublishedFile; me: string },
  id: string,
  body: z.infer<typeof commentBodySchema>,
): Promise<Outcome<FeedbackView>> {
  if (!pageIds(context.file).has(body.page)) {
    return { ok: false, refusal: "page" };
  }
  const { row, taken } = await ownRow(id, context.name, "comment", context.me);
  if (taken) return { ok: false, refusal: "annotation" };
  return {
    ok: true,
    value: await save(id, row, { kind: "comment", ...body }, context),
  };
}

/** Deletes the comment `id` of `me` on `name`; whether it was theirs. */
export async function deleteComment(
  name: MockupName,
  id: string,
  me: string,
): Promise<boolean> {
  const { row } = await ownRow(id, name, "comment", me);
  if (!row) return false;
  await GetModel(MockupFeedbackModel).delete(id);
  return true;
}

/**
 * Writes the reply `id` of `me` on a conversation of the published file of
 * `name`; an empty text deletes it. The value is undefined once deleted.
 */
export async function writeReply(
  context: { name: MockupName; file: PublishedFile; me: string },
  id: string,
  { comment, text }: z.infer<typeof replyBodySchema>,
): Promise<Outcome<FeedbackView | undefined>> {
  if (!context.file.conversations.some((entry) => entry.id === comment)) {
    return { ok: false, refusal: "annotation" };
  }
  const { row, taken } = await ownRow(id, context.name, "reply", context.me);
  if (taken || (row && row.comment !== comment)) {
    return { ok: false, refusal: "annotation" };
  }
  if (text.trim() === "") {
    if (row) await GetModel(MockupFeedbackModel).delete(id);
    return { ok: true, value: undefined };
  }
  return {
    ok: true,
    value: await save(id, row, { kind: "reply", comment, text }, context),
  };
}

/**
 * Writes the answer of `me` to the open question `question` of the published
 * file of `name`, one per member and question, which keeps its id; an empty
 * text deletes it. The value is undefined once deleted.
 */
export async function writeAnswer(
  context: { name: MockupName; file: PublishedFile; me: string },
  question: number,
  { text }: z.infer<typeof answerBodySchema>,
): Promise<Outcome<FeedbackView | undefined>> {
  const asked = context.file.questions.find((entry) => entry.id === question);
  if (asked?.status !== "open") return { ok: false, refusal: "question" };
  const id = answerId(context.name, question, context.me);
  const { row } = await ownRow(id, context.name, "answer", context.me);
  if (text.trim() === "") {
    if (row) await GetModel(MockupFeedbackModel).delete(id);
    return { ok: true, value: undefined };
  }
  return {
    ok: true,
    value: await save(id, row, { kind: "answer", question, text }, context),
  };
}

/** The id of the answer of `me` to `question` on `name`: the same on every write, so two writes at once keep one row, and it names no user. */
function answerId(name: MockupName, question: number, me: string): string {
  return createHash("sha256")
    .update(`${name}\0${question}\0${me}`)
    .digest("base64url")
    .slice(0, 32);
}
