import { Logging } from "@antelopejs/interface-core/logging";

let isStopping = false;

/** Set by the module's `start` and `stop`. */
export function setCronsStopping(stopping: boolean): void {
  isStopping = stopping;
}

/**
 * Logs a cron's failure, unless the module is stopping: a stop takes the
 * database from under a run, and a later run does its work again.
 */
export function logCronFailure(
  ...failure: Parameters<typeof Logging.Error>
): void {
  if (!isStopping) Logging.Error(...failure);
}
