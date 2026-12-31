import { z } from "zod";
import {
  defaultMockupsDir,
  isCustomerNote,
  updateAnnotation,
} from "../../mockup";
import { defineTool, jsonResult, textResult } from "../tool";
import { mockupArgument, withMockup } from "./mockup-support";

/** `mockup_resolve_annotation`: marks a reviewer's note done. */
export const mockupResolveAnnotationTool = defineTool({
  name: "mockup_resolve_annotation",
  title: "Resolve a mockup annotation",
  description:
    "Marks one annotation of a mockup resolved, after you addressed it in the spec. Sets its status to 'resolved' and stamps resolvedAt and resolvedVersion (the history version that is newest now, so write the spec first); writes only mockups/<mockup>/annotations.json, never the spec. Answers the updated annotation. An unknown mockup or id is an error: call mockup_annotations to list the ids. Resolving a resolved annotation changes nothing. A customer's comment (its id starts with customer-) is an error: propose its reply with mockup_propose_reply, and the user closes it when they send that reply.",
  effect: "builder",
  designContext: true,
  alwaysLoad: true,
  input: z.object({
    mockup: mockupArgument,
    id: z.string().describe("An annotation id from mockup_annotations."),
  }),
  run: ({ mockup, id }) =>
    withMockup(mockup, async (name) => {
      if (isCustomerNote({ id })) {
        return textResult(
          `Annotation "${id}" is a customer's comment, which only the user closes: propose its reply and outcome with mockup_propose_reply.`,
          true,
        );
      }
      const updated = await updateAnnotation(
        name,
        id,
        { status: "resolved" },
        defaultMockupsDir(),
      );
      if (updated.kind === "updated") return jsonResult(updated.annotation);
      return textResult(
        updated.kind === "no_mockup"
          ? `Mockup "${name}" does not exist: no mockups/${name}/ directory.`
          : `Mockup "${name}" has no annotation "${id}". Call mockup_annotations to list its ids.`,
        true,
      );
    }),
});
