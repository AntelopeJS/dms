import type {
  QueryOutputKind,
  QueryStructure,
} from "@antelopejs/interface-dms-builder";
import { type CallExpression, type MethodDeclaration, Node } from "ts-morph";
import { literalString, optionMember } from "./constant-value";
import { getObjectProperty } from "./literals";
import {
  COMPARISON_PARAMETERS,
  outputForResponseKey,
  responseForHelper,
} from "./query-emit";

/** What unwrapping a route's return produced: the call, and how it was dressed. */
export interface UnwrappedResponse {
  call: CallExpression;
  output: QueryOutputKind;
  response?: QueryStructure["response"];
  compare?: boolean;
  /** What the route calls the series. */
  label?: string;
}

/**
 * `model.m(...)` out of `model.m(...).run()`, the call a route awaits to run
 * the query the method returns. A call that is not a `.run()` over another call
 * is its own model call, so a route written before queries needed `.run()`
 * still reads back.
 */
function modelCallOf(call: CallExpression): CallExpression {
  const callee = call.getExpression();
  if (
    !Node.isPropertyAccessExpression(callee) ||
    callee.getName() !== "run" ||
    call.getArguments().length > 0
  ) {
    return call;
  }
  const query = callee.getExpression();
  return Node.isCallExpression(query) ? query : call;
}

/**
 * The model call a route's single `return` statement awaits, and how the route
 * dresses its answer: `{ <output>: await model.m(...).run() }` or a helper such
 * as `chartCardData(await model.m(...).run(), { … })`. Anything else is
 * `undefined`.
 */
export function unwrapReturnedCall(
  method: MethodDeclaration,
): UnwrappedResponse | undefined {
  const body = method.getBody();
  if (!body || !Node.isBlock(body)) {
    return undefined;
  }
  const statements = body.getStatements();
  if (statements.length !== 1) {
    return undefined;
  }
  const [statement] = statements;
  if (!Node.isReturnStatement(statement)) {
    return undefined;
  }
  const returned = statement.getExpression();
  if (!returned) {
    return undefined;
  }
  if (Node.isCallExpression(returned)) {
    return unwrapHelperCall(returned);
  }
  if (!Node.isObjectLiteralExpression(returned)) {
    return undefined;
  }
  const properties = returned.getProperties();
  if (properties.length !== 1) {
    return undefined;
  }
  const [property] = properties;
  if (!Node.isPropertyAssignment(property)) {
    return undefined;
  }
  const output = outputForResponseKey(property.getName());
  if (!output) {
    return undefined;
  }
  const initializer = property.getInitializer();
  if (!initializer || !Node.isAwaitExpression(initializer)) {
    return undefined;
  }
  const call = initializer.getExpression();
  return Node.isCallExpression(call)
    ? { call: modelCallOf(call), output }
    : undefined;
}

/** The option a helper is handed the preceding period's calculation under. */
const PREVIOUS_OPTION = "previous";

const LABEL_OPTION = "label";

function withoutSpaces(node: Node): string {
  return node.getText().replace(/\s+/g, "");
}

/** The call a comparison runs: awaited as it is, or only when the request carries both bounds. */
function precedingCall(previous: Node): CallExpression | undefined {
  const guarded =
    Node.isConditionalExpression(previous) &&
    withoutSpaces(previous.getCondition()) ===
      COMPARISON_PARAMETERS.join("&&") &&
    previous.getWhenFalse().getText() === "undefined"
      ? previous.getWhenTrue()
      : previous;
  const awaited = Node.isAwaitExpression(guarded)
    ? guarded.getExpression()
    : undefined;
  return Node.isCallExpression(awaited) ? modelCallOf(awaited) : undefined;
}

/**
 * Whether `previous` is `call` again over the bounds of the preceding period, the
 * only comparison a route is written with.
 */
function repeatsOverPrecedingPeriod(
  previous: Node,
  call: CallExpression,
): boolean {
  const preceding = precedingCall(previous);
  if (
    !preceding ||
    withoutSpaces(preceding.getExpression()) !==
      withoutSpaces(call.getExpression())
  ) {
    return false;
  }
  const current = call.getArguments().map(withoutSpaces);
  const shifted = preceding
    .getArguments()
    .map(withoutSpaces)
    .filter((argument, index) => argument !== current[index]);
  return (
    shifted.length === COMPARISON_PARAMETERS.length &&
    COMPARISON_PARAMETERS.every(
      (name) =>
        shifted.includes(`newDate(${name})`) ||
        shifted.includes(`newDate(String(${name}))`),
    )
  );
}

/**
 * What a helper is told beside the calculation, or `undefined` when the route tells
 * it something the emitter would not write again.
 */
function readHelperOptions(
  options: Node | undefined,
  call: CallExpression,
): Pick<UnwrappedResponse, "compare" | "label"> | undefined {
  if (!options) {
    return {};
  }
  if (!Node.isObjectLiteralExpression(options)) {
    return undefined;
  }
  const label = literalString(getObjectProperty(options, LABEL_OPTION));
  if (label === undefined && optionMember(options, LABEL_OPTION)) {
    return undefined;
  }
  if (!optionMember(options, PREVIOUS_OPTION)) {
    return { label };
  }
  const previous = getObjectProperty(options, PREVIOUS_OPTION);
  return previous && repeatsOverPrecedingPeriod(previous, call)
    ? { label, compare: true }
    : undefined;
}

/**
 * `return chartCardData(await model.m(...).run(), { … })` — the arrangements a helper
 * builds rather than a property name.
 *
 * Only the first argument is the calculation; {@link readHelperOptions} reads the
 * options that follow, including the preceding period's call.
 */
function unwrapHelperCall(call: CallExpression): UnwrappedResponse | undefined {
  const callee = call.getExpression();
  if (!Node.isIdentifier(callee)) {
    return undefined;
  }
  const answered = responseForHelper(callee.getText());
  if (!answered) {
    return undefined;
  }
  const [first, options] = call.getArguments();
  if (!first || !Node.isAwaitExpression(first)) {
    return undefined;
  }
  const inner = first.getExpression();
  if (!Node.isCallExpression(inner)) {
    return undefined;
  }
  const modelCall = modelCallOf(inner);
  const told = readHelperOptions(options, modelCall);
  return told && { call: modelCall, ...answered, ...told };
}
