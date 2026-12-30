import { Logging } from "@antelopejs/interface-core/logging";

/**
 * Runs a history step that must never fail the write it follows: a failure
 * logs a warning naming `subject`, answers undefined, and the write stands.
 */
export async function keepingHistory<Result>(
  subject: string,
  step: () => Result | Promise<Result>,
): Promise<Result | undefined> {
  try {
    return await step();
  } catch (error) {
    Logging.Warn(`[DMS] ${subject}: its history could not be kept`, error);
    return undefined;
  }
}
