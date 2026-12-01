import { DesignError, type DesignIssue } from "./design-error";

export function throwIssues(issues: readonly DesignIssue[]): void {
  if (issues.length === 0) return;
  const distinct = new Map(
    issues.map((issue) => [
      JSON.stringify([issue.file, issue.path, issue.message]),
      issue,
    ]),
  );
  throw new DesignError([...distinct.values()]);
}
