import type { isObject } from "../../../../dms-core/app/utils/type-check";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { statePageId } from "./mockupPageStates";
import { isOptionalList, isOptionalString, isRecord } from "./recordGuards";

/** What a step of a flow names that the mockup no longer has: its page, or its page's state. */
export type MockupFlowMissing = "page" | "state";

/** A step of a flow: the page a person is on, in one of its states, and what they do there. */
export interface MockupFlowStep {
  page: string;
  state?: string;
  text: string;
  /** What the step names that the mockup no longer has; absent while it has both. */
  missing?: MockupFlowMissing;
}

/** The steps a person takes instead, when something happens after the main step `after`, counted from 1. */
export interface MockupFlowBranch {
  after: number;
  when: string;
  steps: MockupFlowStep[];
}

/** What one role does, step by step, over the mockup's pages. */
export interface MockupFlow {
  id: string;
  role: string;
  chapter: string;
  title: string;
  description: string;
  rules?: string[];
  steps: MockupFlowStep[];
  branches?: MockupFlowBranch[];
  /** A step names a page or a state the mockup no longer has. */
  review?: true;
}

type Value = Parameters<typeof isObject>[0];

function isFlowStep(value: Value): value is MockupFlowStep {
  return (
    isRecord(value) &&
    isString(value.page) &&
    isOptionalString(value.state) &&
    isString(value.text) &&
    (value.missing === undefined ||
      value.missing === "page" ||
      value.missing === "state")
  );
}

function isFlowBranch(value: Value): value is MockupFlowBranch {
  return (
    isRecord(value) &&
    isNumber(value.after) &&
    isString(value.when) &&
    Array.isArray(value.steps) &&
    value.steps.every(isFlowStep)
  );
}

/** Whether `value` is a flow, every field of it checked. */
export function isMockupFlow(value: Value): value is MockupFlow {
  return (
    isRecord(value) &&
    ["id", "role", "chapter", "title", "description"].every((key) =>
      isString(value[key]),
    ) &&
    isOptionalList(value.rules, isString) &&
    Array.isArray(value.steps) &&
    value.steps.every(isFlowStep) &&
    isOptionalList(value.branches, isFlowBranch) &&
    (value.review === undefined || value.review === true)
  );
}

/** Every step of `flow`: its main steps, then those of each branch. */
export function flowSteps(flow: MockupFlow): MockupFlowStep[] {
  return [
    ...flow.steps,
    ...(flow.branches ?? []).flatMap(({ steps }) => steps),
  ];
}

/** The flows with a step on the page `page`, in their order. */
export function flowsOfPage(
  flows: readonly MockupFlow[],
  page: string,
): MockupFlow[] {
  return flows.filter((flow) =>
    flowSteps(flow).some((step) => step.page === page),
  );
}

/** The flows with a step that draws the page `page` in its state `state`, none for the page's own, in their order. */
export function flowsOfState(
  flows: readonly MockupFlow[],
  page: string,
  state: string | undefined,
): MockupFlow[] {
  return flows.filter((flow) =>
    flowSteps(flow).some(
      (step) =>
        step.missing === undefined &&
        step.page === page &&
        step.state === state,
    ),
  );
}

/**
 * The flows the space `space` shows: those with a step on one of its pages or
 * on a page of no space, such as a page the mockup no longer has. A flow over
 * two spaces shows in both, and every flow shows while no space is chosen.
 */
export function flowsInSpace(
  flows: readonly MockupFlow[],
  spaceOf: ReadonlyMap<string, string | undefined>,
  space: string | undefined,
): readonly MockupFlow[] {
  if (space === undefined) return flows;
  return flows.filter((flow) =>
    flowSteps(flow).some((step) => {
      const own = spaceOf.get(step.page);
      return own === undefined || own === space;
    }),
  );
}

/** The flows of one chapter of a role, in their order. */
export interface FlowChapter {
  title: string;
  flows: MockupFlow[];
}

/** The chapters of one role, in the order their first flow comes. */
export interface FlowRole {
  role: string;
  chapters: FlowChapter[];
}

/** `flows` by role, then by chapter, each in the order its first flow comes. */
export function flowGroups(flows: readonly MockupFlow[]): FlowRole[] {
  const roles = new Map<string, Map<string, MockupFlow[]>>();
  for (const flow of flows) {
    const chapters = roles.get(flow.role) ?? new Map<string, MockupFlow[]>();
    roles.set(flow.role, chapters);
    chapters.set(flow.chapter, [...(chapters.get(flow.chapter) ?? []), flow]);
  }
  return [...roles].map(([role, chapters]) => ({
    role,
    chapters: [...chapters].map(([title, list]) => ({ title, flows: list })),
  }));
}

/** The id the picture of a step is kept under: its page's, or its page state's. */
export function stepPictureId(step: MockupFlowStep): string {
  return step.state === undefined
    ? step.page
    : statePageId(step.page, step.state);
}
