import "typescript";

declare module "typescript" {
  /** Strips the parentheses, assertions and non-null operators around an expression. */
  function skipOuterExpressions(node: Expression): Expression;
}
