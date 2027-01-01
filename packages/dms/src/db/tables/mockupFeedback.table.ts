import {
  Field,
  Index,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const mockupFeedbackTableName = "mockup_feedback";

/** What a member wrote on a mockup on the staging: a comment pinned on a page, a reply on a conversation, or an answer to a question. */
export type MockupFeedbackKind = "comment" | "reply" | "answer";

/**
 * One comment, reply or answer a member wrote on the staging Studio, which
 * outlives a restart and a deployment, in the workspace's own tenant
 * instance: no other workspace reads or writes it. Its key never changes,
 * and it keeps the version of the prepared file it was written on.
 */
@RegisterTable(mockupFeedbackTableName, TENANT_SCHEMA_NAME)
export class MockupFeedback extends Table {
  /** Made of the workspace and `key`, as the rows of every workspace share one key space. */
  @Field("string") declare _id: string;

  /** The id the member's browser gave it, which it keeps for good. */
  @Field("string") declare key: string;

  @Index()
  @Field("string")
  declare mockup: string;

  @Field("string") declare kind: MockupFeedbackKind;

  /** Who wrote it; empty once their account is deleted. */
  @Index()
  @Field("string")
  declare userId: string;

  @Field("string") declare text: string;

  /** The version the prepared file showed when it was first written; absent when that file had none. */
  @Field("number") declare version?: number;

  /** On a comment: the page, or the page's state, it is pinned on. */
  @Field("string") declare page?: string;

  /** On a comment: where on the page, in the pixels of a page drawn at the desktop width. */
  @Field("number") declare x?: number;

  @Field("number") declare y?: number;

  /** On a comment: the space the prepared file was made for; absent from a file of every space. */
  @Field("string") declare space?: string;

  /** On a reply: the id of the conversation it answers. */
  @Field("string") declare comment?: string;

  /** On an answer: the id of the question it answers. */
  @Field("number") declare question?: number;

  @Field("date") declare createdAt: Date;

  @Field("date") declare updatedAt: Date;
}
