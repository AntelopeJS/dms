import {
  Controller,
  Delete,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Route,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { MAX_IMPORT_BODY_BYTES } from "./annotations-import";
import { MOCKUP_API } from "./fixtures";
import { MockupOwnerController } from "./owner-controller";
import {
  createQuestion,
  deleteQuestion,
  type ImportedQuestionAnswers,
  importQuestionAnswers,
  listQuestions,
  type QuestionChange,
  questionDraftSchema,
  type QuestionList,
  questionAnswersImportSchema,
  questionPatchSchema,
  updateQuestion,
} from "./questions";
import type { MockupQuestion } from "./questions-file";
import { HTTP_CONFLICT, nameOf, notFound, readBody } from "./refusals";

/** A question id as a route names it: the decimal name of its file. */
const questionIdSchema = z
  .string()
  .regex(/^[1-9]\d{0,15}$/)
  .transform(Number);

/** The question a change saved, or the answer that says why it saved none. */
function savedOf(change: QuestionChange): MockupQuestion {
  switch (change.kind) {
    case "saved":
      return change.question;
    case "no_mockup":
      throw notFound("mockup");
    case "no_question":
      throw notFound("question");
    case "refused":
      throw new HTTPResult(HTTP_CONFLICT, {
        message: `$dms.refusals.mockup.question_${change.reason}`,
      });
  }
}

/** The question id a route names, or a 404. */
function idOf(raw: string): number {
  const id = questionIdSchema.safeParse(raw);
  if (!id.success) throw notFound("question");
  return id.data;
}

/**
 * The routes the Studio's Questions tab reads and writes a mockup's
 * questions through. A question the team adds is to answer at once; the AI
 * adds drafts with the MCP tools, which only these routes agree to.
 * `POST :name/questions/answers` brings back the answers a customer wrote in
 * the file exported for them, each to the question it names by id.
 */
export function registerQuestionRoutes(mockupsDir: string) {
  class MockupQuestionController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get(":name/questions")
    async list(@Parameter("name") rawName: string): Promise<QuestionList> {
      await this.assertOwner();
      const list = await listQuestions(nameOf(rawName), mockupsDir);
      if (!list) throw notFound("mockup");
      return list;
    }

    @Post(":name/questions")
    async create(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<MockupQuestion> {
      await this.assertOwner();
      const draft = readBody(questionDraftSchema, body);
      return savedOf(
        await createQuestion(nameOf(rawName), draft, "team", mockupsDir),
      );
    }

    @Post(":name/questions/answers")
    async importAnswers(
      @Parameter("name") rawName: string,
      @JSONBody(MAX_IMPORT_BODY_BYTES) body: unknown,
    ): Promise<ImportedQuestionAnswers> {
      await this.assertOwner();
      const imported = await importQuestionAnswers(
        nameOf(rawName),
        readBody(questionAnswersImportSchema, body),
        mockupsDir,
      );
      if (!imported) throw notFound("mockup");
      return imported;
    }

    @Route("handler", "patch", ":name/questions/:id")
    async update(
      @Parameter("name") rawName: string,
      @Parameter("id") rawId: string,
      @JSONBody() body: unknown,
    ): Promise<MockupQuestion> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const patch = readBody(questionPatchSchema, body);
      return savedOf(
        await updateQuestion(name, idOf(rawId), patch, "team", mockupsDir),
      );
    }

    @Delete(":name/questions/:id")
    async remove(
      @Parameter("name") rawName: string,
      @Parameter("id") rawId: string,
    ): Promise<{ id: number }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const id = idOf(rawId);
      const removed = await deleteQuestion(name, id, mockupsDir);
      if (removed.kind === "no_mockup") throw notFound("mockup");
      if (removed.kind === "no_question") throw notFound("question");
      return { id };
    }
  }
  return MockupQuestionController;
}
