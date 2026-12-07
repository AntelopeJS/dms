import { z } from "zod";

export const DOCTOR_CHECKS = [
  "unguarded-route",
  "action-permission-unchecked",
  "block-url-unguarded",
  "default-routes",
  "untenanted-model",
  "select-field-default-granted",
  "exported-field-hidden",
] as const;

export type DoctorCheck = (typeof DOCTOR_CHECKS)[number];

/** Where to make the fix. */
export interface DoctorSource {
  /** The class, or `Class.member`, to change, such as `OrderController.refund`. */
  symbol: string;
  /** Its declaration's file, relative to the project root, when the runtime maps it back. */
  file?: string;
  /** 1-based line of that declaration. */
  line?: number;
}

export interface DoctorFinding {
  check: DoctorCheck;
  /** What the finding names: a route as `POST /api/orders/:id/refund`, a model as `Order`, a field as `OrderDataAPI.email`. Stable across runs: suppressions match on it. */
  subject: string;
  source: DoctorSource;
  /** One sentence: what is wrong and who can exploit it. */
  message: string;
  /** One sentence: what to change. */
  fix: string;
  /** Full ids of the pages the finding concerns: the page whose controller serves the route, and every page whose block option or action reaches it. Empty for a finding no page reaches. */
  pages: string[];
}

/** The answer of `dms_doctor`, shaped like `mockup_write_spec`'s: `done` only when no finding is left. */
export interface DoctorReport {
  done: boolean;
  findings: DoctorFinding[];
}

/** `dms_doctor`'s answer as a client parses it. */
export const DoctorReportSchema: z.ZodType<DoctorReport> = z.object({
  done: z.boolean(),
  findings: z.array(
    z.object({
      check: z.enum(DOCTOR_CHECKS),
      subject: z.string(),
      source: z.object({
        symbol: z.string(),
        file: z.string().optional(),
        line: z.number().optional(),
      }),
      message: z.string(),
      fix: z.string(),
      pages: z.array(z.string()),
    }),
  ),
});

const CHECK_ORDER: ReadonlyMap<DoctorCheck, number> = new Map(
  DOCTOR_CHECKS.map((check, index) => [check, index]),
);

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Sorts findings by check order, then subject, then source symbol, and never modifies `findings`. */
export function sortFindings(
  findings: readonly DoctorFinding[],
): DoctorFinding[] {
  return [...findings].sort(
    (left, right) =>
      (CHECK_ORDER.get(left.check) ?? 0) -
        (CHECK_ORDER.get(right.check) ?? 0) ||
      compareText(left.subject, right.subject) ||
      compareText(left.source.symbol, right.source.symbol),
  );
}

/**
 * One line of a finding, compiler style so a terminal makes it clickable:
 * `<file>:<line>: <check> <subject>`, or `<symbol>: <check> <subject>` when no
 * file is known.
 */
export function formatFinding(finding: DoctorFinding): string {
  const { file, line, symbol } = finding.source;
  const where = file === undefined ? symbol : `${file}:${line ?? 1}`;
  return `${where}: ${finding.check} ${finding.subject}`;
}
