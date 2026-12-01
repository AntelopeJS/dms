/** One problem in a design system, with the file and the path it sits at when known. */
export interface DesignIssue {
  /** The file, relative to the design directory. */
  readonly file?: string;
  /** The token path, such as `color.brand.500`, or the JSON path inside the file, such as `roles.primary`. */
  readonly path?: string;
  readonly message: string;
}

function describeIssue({ file, path, message }: DesignIssue): string {
  const where = [file, path].filter((part) => part !== undefined).join(" ");
  return where === "" ? message : `${where}: ${message}`;
}

/** Thrown when a design system cannot be read or compiled. `issues` lists every problem found, not only the first. */
export class DesignError extends Error {
  readonly issues: readonly DesignIssue[];

  constructor(issues: readonly DesignIssue[]) {
    super(issues.map(describeIssue).join("\n"));
    this.name = "DesignError";
    this.issues = issues;
  }
}
