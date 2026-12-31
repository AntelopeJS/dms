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

  /** Takes a deleted user's name off what they wrote: it stays, read only, for the team. */
  async forgetAuthor(userId: string): Promise<void> {
    await this.table.getAll(userId, "userId").update({ userId: "" }).run();
  }
}
