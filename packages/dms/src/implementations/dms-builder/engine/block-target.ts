import {
  type CallExpression,
  type ClassDeclaration,
  type Expression,
  Node,
  type ObjectLiteralExpression,
  type PropertyDeclaration,
} from "ts-morph";
import { isControllerLeadingBlock } from "./catalog";
import { type BuilderChain, resolveAndUnwrap } from "./chain";
import { literalString } from "./constant-value";
import { findReferencedResource } from "./resource-index";

export interface BlockTarget {
  /** The block type its factory names, when the catalog knows it. */
  type?: string;
  factoryCall: CallExpression;
  childCalls: CallExpression[];
  chainExpr: Expression;
  childCall?: CallExpression;
  optionsObj?: ObjectLiteralExpression;
  editable: boolean;
  /** Options object is the second argument (after a leading controller class). */
  controllerArg: boolean;
}

export type TargetResult =
  | { ok: true; target: BlockTarget }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "opaque" };

export function staticProperty(
  cls: ClassDeclaration,
  name: string,
): PropertyDeclaration | undefined {
  return cls
    .getStaticProperties()
    .find(
      (prop): prop is PropertyDeclaration =>
        Node.isPropertyDeclaration(prop) && prop.getName() === name,
    );
}

function childCallById(
  chain: BuilderChain,
  id: string,
): CallExpression | undefined {
  return chain.childCalls.find(
    (call) => literalString(call.getArguments()[0]) === id,
  );
}

interface UnwrappedBlock {
  ok: true;
  chain: BuilderChain;
  chainExpr: Expression;
}

function unwrapBlock(
  expr: Expression,
): UnwrappedBlock | Extract<TargetResult, { reason: "opaque" }> {
  const unwrapped = resolveAndUnwrap(expr);
  const { chain, rootExpr } = unwrapped;
  if (unwrapped.opaqueReason || !chain || !rootExpr) {
    return { ok: false, reason: "opaque" };
  }
  if (rootExpr.getSourceFile() !== expr.getSourceFile()) {
    return { ok: false, reason: "opaque" };
  }
  return {
    ok: true,
    chain,
    chainExpr: rootExpr,
  };
}

function toTarget(
  { chain, chainExpr }: UnwrappedBlock,
  childCall?: CallExpression,
): BlockTarget {
  const controllerArg = isControllerLeadingBlock(chain.factory);
  const optionsArg = chain.factoryCall.getArguments()[controllerArg ? 1 : 0];
  const optionsObj = Node.isObjectLiteralExpression(optionsArg)
    ? optionsArg
    : undefined;
  return {
    type: chain.factory,
    factoryCall: chain.factoryCall,
    childCalls: chain.childCalls,
    chainExpr,
    childCall,
    optionsObj,
    editable: !optionsArg || optionsObj !== undefined,
    controllerArg,
  };
}

export function resolveBlockTarget(
  cls: ClassDeclaration,
  segments: string[],
): TargetResult {
  const [head, ...rest] = segments;
  const init = staticProperty(cls, head)?.getInitializer();
  if (!init) {
    return { ok: false, reason: "not_found" };
  }
  let current = unwrapBlock(init);
  if (!current.ok) {
    return current;
  }
  let childCall: CallExpression | undefined;
  for (const segment of rest) {
    childCall = childCallById(current.chain, segment);
    const childExpr = childCall?.getArguments()[1];
    if (!childCall || !childExpr || !Node.isExpression(childExpr)) {
      return { ok: false, reason: "not_found" };
    }
    const next = unwrapBlock(childExpr);
    if (!next.ok) {
      return next;
    }
    current = next;
  }
  return { ok: true, target: toTarget(current, childCall) };
}

/** The block's type, and the resource it reads when its leading argument names one. */
export function typedBlock(target: BlockTarget) {
  const leading = target.controllerArg
    ? target.factoryCall.getArguments()[0]
    : undefined;
  return {
    type: target.type,
    controller:
      leading && Node.isIdentifier(leading)
        ? findReferencedResource(leading)?.ref
        : undefined,
  };
}
