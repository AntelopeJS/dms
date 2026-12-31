import type {
  MockupFlow,
  MockupFlowMissing,
  MockupFlowState,
  MockupFlowStep,
  MockupFlowStepState,
} from "./flow-model";
import type { MockupWarning } from "./model";
import { isHeldOutsideSpec } from "./slug";
import type { MockupPageState } from "./state";
import { userText } from "./warning-text";

/** The flows of a spec checked against its compiled pages, and a warning for each step naming what the mockup no longer has. */
export interface CompiledFlows {
  flows?: MockupFlowState[];
  warnings: MockupWarning[];
}

function missingOf(
  step: MockupFlowStep,
  states: ReadonlyMap<string, ReadonlySet<string>>,
): MockupFlowMissing | undefined {
  const named = states.get(step.page);
  if (named === undefined) {
    return isHeldOutsideSpec(step.page) ? undefined : "page";
  }
  return step.state !== undefined && !named.has(step.state)
    ? "state"
    : undefined;
}

function warningOf(
  flow: MockupFlow,
  step: MockupFlowStep,
  missing: MockupFlowMissing,
  at: string,
): MockupWarning {
  if (missing === "page") {
    const path = `${at}/page`;
    return {
      path,
      message: `flow "${flow.id}" has a step on the page "${step.page}", which the mockup no longer has: the flow is to review`,
      fix: `propose to the user the page this step is on now and write it once they agree, { "op": "replace", "path": "${path}", "value": "<page id>" }, or remove the step if they say so`,
      ...userText(
        `Flow "${flow.id}" names a page that is gone`,
        "Point the step at a page",
      ),
    };
  }
  const path = `${at}/state`;
  return {
    path,
    message: `flow "${flow.id}" has a step on the state "${step.state}" of the page "${step.page}", which the page no longer has: the flow is to review`,
    fix: `propose to the user the state this step shows now and write it once they agree, { "op": "replace", "path": "${path}", "value": "<state name>" }, or { "op": "remove", "path": "${path}" } to show the page itself`,
    ...userText(
      `Flow "${flow.id}" names a state that is gone`,
      "Point the step at a state of the page",
    ),
  };
}

/**
 * `spec`'s flows, each step marked with what it names that `pages` lacks:
 * a step is never dropped, and a flow with one such step is to review.
 */
export function compileFlows(
  flows: readonly MockupFlow[] | undefined,
  pages: readonly MockupPageState[],
): CompiledFlows {
  if (!flows?.length) return { warnings: [] };
  const states = new Map(
    pages.map((page) => [
      page.id,
      new Set((page.states ?? []).map(({ name }) => name)),
    ]),
  );
  const warnings: MockupWarning[] = [];
  const compiled = flows.map((flow, index): MockupFlowState => {
    const before = warnings.length;
    const checked = (
      steps: readonly MockupFlowStep[],
      at: string,
    ): MockupFlowStepState[] =>
      steps.map((step, position) => {
        const missing = missingOf(step, states);
        if (missing === undefined) return step;
        warnings.push(warningOf(flow, step, missing, `${at}/${position}`));
        return { ...step, missing };
      });
    const base = `/flows/${index}`;
    const steps = checked(flow.steps, `${base}/steps`);
    const branches = flow.branches?.map((branch, at) => ({
      ...branch,
      steps: checked(branch.steps, `${base}/branches/${at}/steps`),
    }));
    return {
      ...flow,
      steps,
      ...(branches && { branches }),
      ...(warnings.length > before && { review: true as const }),
    };
  });
  return { flows: compiled, warnings };
}
