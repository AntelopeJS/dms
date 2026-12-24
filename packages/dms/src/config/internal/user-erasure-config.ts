/**
 * When the DMS goes on with the deletion of an account that a server stop cut,
 * and runs again the `Hook.USER_DELETED` handlers that failed.
 */
export interface UserErasureConfig {
  /** How often each instance looks for a deletion or a handler to try again. */
  pollEveryMs: number;
  /** The wait after the first failure. Each later one doubles it. */
  firstRetryMs: number;
  /** The longest wait between two tries. */
  maxRetryMs: number;
  /** How long after an instance stopped another one takes its work over. */
  holdMs: number;
  /**
   * How long after the deletion the handler of a module that is no longer
   * installed is waited for, before the DMS gives up and forgets the member.
   */
  missingModuleMs: number;
}
