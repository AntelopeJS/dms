import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { runChecks } from "./checks";
import { type DoctorReport, sortFindings } from "./findings";
import { readInventory } from "./read-inventory";
import { applySuppressions, readSuppressions } from "./suppressions";

export * from "./findings";
export { SUPPRESSIONS_FILE, SuppressionsError } from "./suppressions";

/**
 * What the project got wrong, read from the registries the DMS built at
 * startup: every check runs, the project's accepted findings are dropped, and
 * the rest come sorted. `done` is true when none is left.
 *
 * @throws {SuppressionsError} When the project's suppressions file does not parse
 */
export async function runDoctor(): Promise<DoctorReport> {
  const { projectPath } = await GetRuntimeInfo();
  const suppressions = await readSuppressions(projectPath);
  const inventory = await readInventory(projectPath);
  const findings = sortFindings(
    applySuppressions(runChecks(inventory), suppressions),
  );
  return { done: findings.length === 0, findings };
}
