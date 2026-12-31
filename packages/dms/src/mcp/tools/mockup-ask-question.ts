import { z } from "zod";
import {
  createQuestion,
  defaultMockupsDir,
  type QuestionChange,
  questionDraftSchema,
  questionPatchSchema,
  updateQuestion,
} from "../../mockup";
import { defineTool, jsonResult, textResult } from "../tool";
import { mockupArgument, withMockup } from "./mockup-support";

/** What a question tool answers for `change`. */
export function questionResult(name: string, change: QuestionChange) {
  switch (change.kind) {
    case "saved":
      return jsonResult({
        id: change.question.id,
        number: change.question.number,
        status: change.question.status,
      });
    case "no_mockup":
      return textResult(
        `Mockup "${name}" does not exist: no mockups/${name}/ directory.`,
        true,
      );
    case "no_question":
      return textResult(
        `Mockup "${name}" has no such question. Call mockup_questions to list their ids.`,
        true,
      );
    case "refused":
      return textResult(
        {
          team_only:
            "Only the user changes this: rewording a question they agreed to, agreeing to a draft, asking a question again and writing an answer down happen in the Studio's Questions tab. Of a question they agreed to, you change only its link.",
          status:
            "The question cannot move there from where it stands: only a question to_process is marked answered.",
          draft_answer:
            "A draft never reached the customer, so it has no answer.",
        }[change.reason],
        true,
      );
  }
}

/** `mockup_ask_question`: writes a question for the customer as a draft the user agrees to. */
export const mockupAskQuestionTool = defineTool({
  name: "mockup_ask_question",
  title: "Ask the customer a question",
  description:
    "Writes a question the team must ask the customer, when a decision of the mockup needs the customer's answer: when the user picks Ask the customer in dms-grill, or says only the customer knows. Without id it adds a draft under the next number: the user reads it in the Studio's Questions tab, edits it or not and agrees to it, and only then can it reach the customer. With id it changes that question: any field of a draft, or only the link of a question the user agreed to, to the page or flow it is about now (after the one it named was renamed or removed), never taking it out. text is the question, short and plain, in the language of the customer, with no word of the spec or the code; detail what helps the customer answer (the cases, what the mockup shows now); addressee who must answer, as the customer names them (a person or a role); topic the part of the app it belongs to; link the page { page: <page id> } or the flow { flow: <flow id> } it is about. Send null or an empty string to take a field out. Writes only mockups/<mockup>/questions/<id>.json. Answers { id, number, status }.",
  effect: "builder",
  input: z.object({
    mockup: mockupArgument,
    id: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("A question id from mockup_questions, to change it."),
    text: questionPatchSchema.shape.text,
    detail: questionPatchSchema.shape.detail,
    addressee: questionPatchSchema.shape.addressee,
    topic: questionPatchSchema.shape.topic,
    link: questionPatchSchema.shape.link,
  }),
  run: ({ mockup, id, ...fields }) =>
    withMockup(mockup, async (name) => {
      if (id !== undefined) {
        return questionResult(
          name,
          await updateQuestion(name, id, fields, "ai", defaultMockupsDir()),
        );
      }
      const draft = questionDraftSchema.safeParse(
        Object.fromEntries(
          Object.entries(fields).filter(([, value]) => value != null),
        ),
      );
      if (!draft.success) {
        return textResult(
          `A new question needs its text: ${draft.error.message}`,
          true,
        );
      }
      return questionResult(
        name,
        await createQuestion(name, draft.data, "ai", defaultMockupsDir()),
      );
    }),
});
