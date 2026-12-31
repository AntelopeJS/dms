import { z } from "zod";
import { duplicateIds } from "./chrome-model";
import type { Issue } from "./page-rules";
import { SKETCH_STATE_PATTERN } from "./sketch-limits";
import { pageIdSchema, pageRefSchema } from "./slug";
import { userText } from "./warning-text";

const FLOW_TITLE_MAX = 80;
const FLOW_TEXT_MAX = 300;
const FLOW_ROLE_MAX = 60;

const text = (max: number) => z.string().trim().min(1).max(max);

/** A step of a flow: the page a person is on, in one of its states, and what they do there. */
const flowStepSchema = z
  .object({
    page: pageRefSchema.meta({
      description:
        "The id of the page the person is on. The step draws the page as it is now, so a changed page changes the flow.",
    }),
    state: z.string().regex(SKETCH_STATE_PATTERN).optional().meta({
      description:
        "The name of one of the page's states, a key of its states. Left out, the step draws the page itself.",
    }),
    text: text(FLOW_TEXT_MAX).meta({
      description:
        "One sentence, in plain words, of what the person does on the page, naming them: Nora scans the invoice.",
    }),
  })
  .strict();

/** A branch of a flow: the steps a person takes instead, when something happens after one of the main steps. */
const flowBranchSchema = z
  .object({
    after: z.number().int().min(1).meta({
      description:
        "The number of the main step the branch leaves from, as the Studio numbers them: 1 for the first.",
    }),
    when: text(FLOW_TITLE_MAX).meta({
      description:
        "What happens, in a few words, which the Studio shows after If: Invoice lost.",
    }),
    steps: z.array(flowStepSchema).min(1),
  })
  .strict();

/** What one role does, step by step, over the mockup's pages. */
const flowSchema = z
  .object({
    id: pageIdSchema,
    role: text(FLOW_ROLE_MAX).meta({
      description:
        "Who does it, as the people of the app name their job: Seller. The Studio lists the flows by role, then by chapter.",
    }),
    chapter: text(FLOW_TITLE_MAX).meta({
      description:
        "What part of the role's work it belongs to, which groups the role's flows: Sell.",
    }),
    title: text(FLOW_TITLE_MAX).meta({
      description:
        "What the person does, as a short phrase: Take back an item.",
    }),
    description: text(FLOW_TEXT_MAX).meta({
      description: "One sentence saying what the flow is for.",
    }),
    rules: z.array(text(FLOW_TEXT_MAX)).optional().meta({
      description:
        "The rules the person follows on the way, each one sentence, which the Studio shows in full above the steps.",
    }),
    steps: z.array(flowStepSchema).min(1),
    branches: z.array(flowBranchSchema).optional(),
  })
  .strict();

export type MockupFlow = z.infer<typeof flowSchema>;
export type MockupFlowStep = z.infer<typeof flowStepSchema>;

/** The `flows` of a spec, in the order the Studio lists them within each role and chapter. */
export const flowsSchema = z.array(flowSchema).meta({
  description:
    "What each role does, step by step, over the pages: one flow per task a person carries out. A step points to a page and one of its states and keeps no copy of it, so a changed page changes every flow that uses it. A step whose page or state is gone is kept and the flow is marked To review.",
});

/** Reports what the schema leaves open in a spec's `flows`: an id given twice, and a branch leaving from a step the flow lacks. */
export function flowIssues(flows: readonly MockupFlow[], issue: Issue): void {
  duplicateIds(flows, ["flows"], "flow", issue);
  flows.forEach((flow, index) => {
    flow.branches?.forEach((branch, at) => {
      if (branch.after <= flow.steps.length) return;
      issue(
        ["flows", index, "branches", at, "after"],
        `the flow has ${flow.steps.length} steps: a branch leaves from one of them, 1 to ${flow.steps.length}`,
        userText(
          `No step ${branch.after} to branch from`,
          "Name a step of the flow",
        ),
      );
    });
  });
}

/** What a step of a flow names that the mockup no longer has: its page, or its page's state. */
export type MockupFlowMissing = "page" | "state";

/** A step of a flow as the Studio draws it. */
export interface MockupFlowStepState extends MockupFlowStep {
  /** What the step names that the mockup no longer has; absent while it has both. */
  missing?: MockupFlowMissing;
}

/** A branch of a flow as the Studio draws it. */
export interface MockupFlowBranchState {
  after: number;
  when: string;
  steps: MockupFlowStepState[];
}

/** A flow as the Studio draws it: its steps checked against the pages the mockup has now. */
export interface MockupFlowState {
  id: string;
  role: string;
  chapter: string;
  title: string;
  description: string;
  rules?: string[];
  steps: MockupFlowStepState[];
  branches?: MockupFlowBranchState[];
  /** A step names a page or a state the mockup no longer has: the flow is to review. */
  review?: true;
}
