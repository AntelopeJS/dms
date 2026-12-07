import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { DOCTOR_CHECKS, type DoctorFinding } from "./findings";

/** The file at a project's root that lists the findings the project accepts. */
export const SUPPRESSIONS_FILE = "dms-doctor.suppressions.json";

const SuppressionsSchema = z.array(
  z.strictObject({
    check: z.enum(DOCTOR_CHECKS),
    subject: z.string().min(1),
    reason: z.string().min(1),
  }),
);

export type Suppression = z.infer<typeof SuppressionsSchema>[number];

/** The suppressions file exists and does not parse. */
export class SuppressionsError extends Error {
  constructor(file: string, issue: string) {
    super(`${file} does not parse: ${issue}`);
    this.name = new.target.name;
  }
}

function isMissing(error: Error): boolean {
  return "code" in error && error.code === "ENOENT";
}

/**
 * The project's suppressions; none when it has no file.
 *
 * @throws {SuppressionsError} When the file is not JSON or does not match the schema
 */
export async function readSuppressions(
  projectPath: string,
): Promise<Suppression[]> {
  const file = path.join(projectPath, SUPPRESSIONS_FILE);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (error instanceof Error && isMissing(error)) return [];
    throw error;
  }
  try {
    return SuppressionsSchema.parse(JSON.parse(text));
  } catch (error) {
    throw new SuppressionsError(
      file,
      error instanceof z.ZodError
        ? error.issues
            .map(
              (issue) => `${issue.path.join(".") || "root"}: ${issue.message}`,
            )
            .join("; ")
        : String(error),
    );
  }
}

/** The findings no suppression matches on its check and subject. */
export function applySuppressions(
  findings: readonly DoctorFinding[],
  suppressions: readonly Suppression[],
): DoctorFinding[] {
  return findings.filter(
    (finding) =>
      !suppressions.some(
        (suppression) =>
          suppression.check === finding.check &&
          suppression.subject === finding.subject,
      ),
  );
}
