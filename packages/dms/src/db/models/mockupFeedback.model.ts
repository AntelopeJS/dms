import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { MockupFeedback, mockupFeedbackTableName } from "../tables";

export class MockupFeedbackModel extends BasicDataModel(
  MockupFeedback,
  mockupFeedbackTableName,
) {
  /** Every comment, reply and answer written on `mockup`, oldest first. */
  async listMockup(mockup: string): Promise<MockupFeedback[]> {
    const rows = await this.getBy("mockup", mockup);
    return rows.sort(
      (left, right) => left.createdAt.getTime() - right.createdAt.getTime(),
    );
  }

  /** How many comments, replies and answers `userId` wrote on `mockup`. */
  countMember(mockup: string, userId: string): Promise<number> {
    return this.table
      .getAll(userId, "userId")
      .filter((row) => row.key("mockup").eq(mockup))
      .count()
      .run();
  }

  /** How many comments the members wrote on `mockup`. */
  countComments(mockup: string): Promise<number> {
    return this.table
      .getAll(mockup, "mockup")
      .filter((row) => row.key("kind").eq("comment"))
      .count()
      .run();
  }

  /** Deletes the replies on the comment `comment` of `mockup`. */
  async deleteReplies(mockup: string, comment: string): Promise<void> {
    await this.table
      .getAll(mockup, "mockup")
      .filter((row) =>
        row.key("kind").eq("reply").and(row.key("comment").eq(comment)),
      )
      .delete()
      .run();
  }

  /** Takes a deleted user's name off what they wrote: it stays, read only, for the team. */
  async forgetAuthor(userId: string): Promise<void> {
    await this.table
      .filter((row) => row.key("userId").eq(userId))
      .update({ userId: "" })
      .run();
  }
}
