import { createHash } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { z } from "zod";
import { type MockupFeedback, MockupFeedbackModel } from "../../db";
import type { MockupName } from "../model";
import type { StagingFile } from "./reader";

/** The most a comment or a reply holds, as the customer file keeps them. */
const COMMENT_MAX_LENGTH = 2000;
/** The most an answer to a question holds, as the customer file keeps it. */
const ANSWER_MAX_LENGTH = 8000;
/** The widest and longest a page is drawn, in the pixels of the desktop width. */
const MAX_PAGE_SIDE = 100_000;
/** The most comments, replies and answers one member keeps on one mockup: far more than a review takes, and a bound on what one member stores. */
export const MAX_FEEDBACK_PER_MEMBER = 1000;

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
  comment?: string;
  question?: number;
  /** The name of who wrote it; empty when they have none, or their account is gone. */
  author: string;
  mine: boolean;
}

/** Why a write is refused: what it names is not in the staging file, the id is another one's, or the member wrote {@link MAX_FEEDBACK_PER_MEMBER} already. */
export type FeedbackRefusal = "page" | "annotation" | "question" | "full";

type Outcome<Value> =
  | { ok: true; value: Value }
  | { ok: false; refusal: FeedbackRefusal };

/** Who writes on a mockup of the staging: the member `me`, in the workspace `tenant`, on the staging file of `name` as that workspace reads it, with every row its members wrote on it and the keys of those its conversations hold. */
export interface StagingContext {
  tenant: string;
  name: MockupName;
  file: StagingFile;
  me: string;
  rows: readonly MockupFeedback[];
  held: ReadonlySet<string>;
}

/** The rows of the workspace `tenant`, which no other workspace reads or writes. */
const feedbackModel = (tenant: string) => GetModel(MockupFeedbackModel, tenant);

function viewOf(
  row: MockupFeedback,
  me: string,
  names: ReadonlyMap<string, string>,
): FeedbackView {
  return {
    id: row.kind === "answer" ? `answer-${row.question}` : row.key,
    kind: row.kind,
    text: row.text,
    at: row.updatedAt.toISOString(),
    ...(row.version !== undefined && { version: row.version }),
    ...(row.page !== undefined && { page: row.page }),
    ...(row.x !== undefined && { x: row.x }),
    ...(row.y !== undefined && { y: row.y }),
    ...(row.comment !== undefined && { comment: row.comment }),
    ...(row.question !== undefined && { question: row.question }),
    author: (row.userId && names.get(row.userId)) ?? "",
    mine: row.userId !== "" && row.userId === me,
  };
}

/** The name of each user of `rows`, never their email, which an account signed up without a name bears as its name. */
async function namesOf(
  rows: readonly MockupFeedback[],
): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap(({ userId }) => userId || []))];
  if (ids.length === 0) return new Map();
  const users = await GetModel(UserModel).getBy("_id", ...ids);
  return new Map(
    users.map((user) => [user._id, user.name === user.email ? "" : user.name]),
  );
}

/** Every comment, reply and answer the workspace `tenant` wrote on `name`, oldest first. */
export function rowsOf(
  tenant: string,
  name: MockupName,
): Promise<MockupFeedback[]> {
  return feedbackModel(tenant).listMockup(name);
}

/** The rows of `context` as `me` reads them, but those its conversations hold, which show there. */
export async function feedbackOf(
  context: Pick<StagingContext, "rows" | "held" | "me">,
): Promise<FeedbackView[]> {
  return (await feedbackReader(context))(context.me);
}

/** How each member reads the rows of `context`, as {@link feedbackOf} answers them, with the names of their authors read once for every member. */
export async function feedbackReader({
  rows,
  held,
}: Pick<StagingContext, "rows" | "held">): Promise<
  (me: string) => FeedbackView[]
> {
  const loose = rows.filter((row) => !held.has(row.key));
  const names = await namesOf(loose);
  return (me) => loose.map((row) => viewOf(row, me, names));
}

/** How many comments the members of the workspace `tenant` wrote on `name`. */
export async function commentCount(
  tenant: string,
  name: MockupName,
): Promise<number> {
  return feedbackModel(tenant).countComments(name);
}

/** The pages and states of `file`, each by its id. */
function pageIds(file: StagingFile): Set<string> {
  return new Set(
    file.pages.flatMap(({ id, states = [] }) => [
      id,
      ...states.map((state) => state.id),
    ]),
  );
}

/** The `_id` of the row of `id` in the workspace `tenant`: the rows of every workspace share one key space, so two workspaces may use the same id. */
function rowIdOf(tenant: string, id: string): string {
  return createHash("sha256").update(`${tenant}\0${id}`).digest("hex");
}

/** Whether `id` names a conversation of `file`, whose replies no comment of a member may claim. */
function namesConversation(file: StagingFile, id: string): boolean {
  return file.conversations.some((entry) => entry.id === id);
}

/** What `me` wrote on `name` under `id`, unless another member, another mockup or another kind holds that id. */
async function ownRow(
  id: string,
  kind: MockupFeedback["kind"],
  { tenant, name, me }: Pick<StagingContext, "tenant" | "name" | "me">,
): Promise<{ row?: MockupFeedback; taken: boolean }> {
  const row = await feedbackModel(tenant).get(rowIdOf(tenant, id));
  if (!row) return { taken: false };
  const isOwn = row.mockup === name && row.kind === kind && row.userId === me;
  return isOwn ? { row, taken: false } : { taken: true };
}

/**
 * Writes `fields` under `id` for `me`: a new row keeps the version the
 * staging shows. Refused when another member took `id` at the
 * same moment, when the row was deleted meanwhile, or when it is new and
 * `me` wrote {@link MAX_FEEDBACK_PER_MEMBER} already.
 */
async function save(
  id: string,
  existing: MockupFeedback | undefined,
  fields: Partial<MockupFeedback> & Pick<MockupFeedback, "kind" | "text">,
  { tenant, name, file, me }: StagingContext,
): Promise<Outcome<FeedbackView>> {
  const model = feedbackModel(tenant);
  const rowId = rowIdOf(tenant, id);
  const now = new Date();
  const changed = { ...fields, updatedAt: now };
  if (existing) {
    await model.update(rowId, changed);
  } else {
    if ((await model.countMember(name, me)) >= MAX_FEEDBACK_PER_MEMBER) {
      return { ok: false, refusal: "full" };
    }
    try {
      await model.insert({
        _id: rowId,
        key: id,
        mockup: name,
        userId: me,
        version: file.version,
        ...changed,
        createdAt: now,
      });
    } catch (error) {
      const raced = await model.get(rowId);
      if (!raced) throw error;
      if (
        raced.userId !== me ||
        raced.kind !== fields.kind ||
        raced.mockup !== name
      ) {
        return { ok: false, refusal: "annotation" };
      }
      await model.update(rowId, changed);
    }
  }
  const row = await model.get(rowId);
  if (!row) return { ok: false, refusal: "annotation" };
  return { ok: true, value: viewOf(row, me, await namesOf([row])) };
}

/** Writes the comment `id` of `me` on a page of the staging file of `name`. */
export async function writeComment(
  context: StagingContext,
  id: string,
  body: z.infer<typeof commentBodySchema>,
): Promise<Outcome<FeedbackView>> {
  if (!pageIds(context.file).has(body.page)) {
    return { ok: false, refusal: "page" };
  }
  const { row, taken } = await ownRow(id, "comment", context);
  if (taken || namesConversation(context.file, id)) {
    return { ok: false, refusal: "annotation" };
  }
  return save(id, row, { kind: "comment", ...body }, context);
}

/** Deletes the comment `id` of `me` on `name`, and the replies on it unless `id` names a conversation of a customer file, whose replies stay; whether it was theirs. A conversation that came from this comment goes with it. */
export async function deleteComment(
  context: StagingContext,
  id: string,
): Promise<boolean> {
  const { row } = await ownRow(id, "comment", context);
  if (!row) return false;
  const model = feedbackModel(context.tenant);
  await model.delete(row._id);
  if (context.held.has(id) || !namesConversation(context.file, id)) {
    await model.deleteReplies(context.name, id);
  }
  return true;
}

/** Whether `comment` names a conversation of the staging file, or a comment a member of the workspace wrote on the mockup. */
async function isConversation(
  { tenant, name, file }: StagingContext,
  comment: string,
): Promise<boolean> {
  if (namesConversation(file, comment)) return true;
  const row = await feedbackModel(tenant).get(rowIdOf(tenant, comment));
  return row?.kind === "comment" && row.mockup === name;
}

/**
 * Writes the reply `id` of `me` on a conversation of the staging file of
 * `name`, or on a comment a member wrote there, which it closes nothing of;
 * an empty text deletes it. The value is undefined once deleted.
 */
export async function writeReply(
  context: StagingContext,
  id: string,
  { comment, text }: z.infer<typeof replyBodySchema>,
): Promise<Outcome<FeedbackView | undefined>> {
  if (!(await isConversation(context, comment))) {
    return { ok: false, refusal: "annotation" };
  }
  const { row, taken } = await ownRow(id, "reply", context);
  if (taken || (row && row.comment !== comment)) {
    return { ok: false, refusal: "annotation" };
  }
  if (text.trim() === "") {
    if (row) await feedbackModel(context.tenant).delete(row._id);
    return { ok: true, value: undefined };
  }
  return save(id, row, { kind: "reply", comment, text }, context);
}

/**
 * Writes the answer of `me` to the open question `question` of the staging
 * file of `name`, one per member and question, which keeps its id; an empty
 * text deletes it. The value is undefined once deleted.
 */
export async function writeAnswer(
  context: StagingContext,
  question: number,
  { text }: z.infer<typeof answerBodySchema>,
): Promise<Outcome<FeedbackView | undefined>> {
  const asked = context.file.questions.find((entry) => entry.id === question);
  if (asked?.status !== "open") return { ok: false, refusal: "question" };
  const id = answerId(context.name, question, context.me);
  const { row } = await ownRow(id, "answer", context);
  if (text.trim() === "") {
    if (row) await feedbackModel(context.tenant).delete(row._id);
    return { ok: true, value: undefined };
  }
  return save(id, row, { kind: "answer", question, text }, context);
}

/**
 * The key of the answer of `me` to `question` on `name`: the same on every
 * write, so two writes at once keep one row. Its colon is outside the ids a
 * comment or a reply takes, so none of them can hold an answer's row, and no
 * member reads it.
 */
function answerId(name: MockupName, question: number, me: string): string {
  const digest = createHash("sha256")
    .update(`${name}\0${question}\0${me}`)
    .digest("base64url");
  return `answer:${digest}`;
}
