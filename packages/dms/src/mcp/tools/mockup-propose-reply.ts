import { z } from "zod";
import {
  annotationTextSchema,
  defaultMockupsDir,
  outcomeSchema,
  proposeReply,
} from "../../mockup";
import { defineTool, jsonResult, textResult } from "../tool";
import { mockupArgument, withMockup } from "./mockup-support";

/** `mockup_propose_reply`: proposes the reply to a customer's comment, which the user sends. */
export const mockupProposeReplyTool = defineTool({
  name: "mockup_propose_reply",
  title: "Propose a reply to a customer's comment",
  description:
    "Proposes the reply to one customer's comment of a mockup (an annotation whose id starts with customer-) and its outcome, in place of the one you proposed before. outcome is fixed when you changed the spec so the page answers the comment (write the spec first), refused when the team declines it (the reply gives the reason), planned when it will be done later, and question when you need an answer from the customer first (the reply asks it). Write the reply to the customer, in the language of their comment, in plain words, with no word of the spec or the code. Nothing reaches the customer and the comment keeps its status: the user reads the reply in the Studio, edits it or not, and sends it; it leaves with the next file sent to the customer. Writes only mockups/<mockup>/annotations.json. Answers { proposed: true }. An unknown mockup or id is an error, and so is a comment of the team: resolve that one with mockup_resolve_annotation.",
  effect: "builder",
  input: z.object({
    mockup: mockupArgument,
    id: z
      .string()
      .describe("A customer's annotation id from mockup_annotations."),
    text: annotationTextSchema.describe("The reply to the customer."),
    outcome: outcomeSchema,
  }),
  run: ({ mockup, id, text, outcome }) =>
    withMockup(mockup, async (name) => {
      const proposed = await proposeReply(
        name,
        id,
        { text, outcome },
        defaultMockupsDir(),
      );
      switch (proposed.kind) {
        case "proposed":
          return jsonResult({ proposed: true });
        case "no_mockup":
          return textResult(
            `Mockup "${name}" does not exist: no mockups/${name}/ directory.`,
            true,
          );
        case "no_annotation":
          return textResult(
            `Mockup "${name}" has no annotation "${id}". Call mockup_annotations to list its ids.`,
            true,
          );
        case "not_customer":
          return textResult(
            `Annotation "${id}" is a comment of the team, which takes no reply: once you addressed it in the spec, resolve it with mockup_resolve_annotation.`,
            true,
          );
      }
    }),
});
