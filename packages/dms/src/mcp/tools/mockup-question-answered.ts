import { z } from "zod";
import { defaultMockupsDir, updateQuestion } from "../../mockup";
import { defineTool } from "../tool";
import { questionResult } from "./mockup-ask-question";
import { mockupArgument, withMockup } from "./mockup-support";

/** `mockup_question_answered`: says the mockup follows the last answer to a question. */
export const mockupQuestionAnsweredTool = defineTool({
  name: "mockup_question_answered",
  title: "Mark a question answered",
  description:
    "Marks one question of a mockup answered, once the spec follows its last answer: call it after the user's yes in dms-grill and the spec write that applies the answer, never before. Only a question to_process takes it; an open question waits for the customer, and the user asks an answered one again in the Studio. Writes only mockups/<mockup>/questions/<id>.json. Answers { id, number, status }.",
  effect: "builder",
  input: z.object({
    mockup: mockupArgument,
    id: z
      .number()
      .int()
      .positive()
      .describe("A question id from mockup_questions."),
  }),
  run: ({ mockup, id }) =>
    withMockup(mockup, async (name) =>
      questionResult(
        name,
        await updateQuestion(
          name,
          id,
          { status: "answered" },
          "ai",
          defaultMockupsDir(),
        ),
      ),
    ),
});
