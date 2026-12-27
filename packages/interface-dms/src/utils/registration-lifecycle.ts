/**
 * Tracks whether a module's automation nodes are registered, so that they
 * register once and a teardown that failed can run again. Hold one instance
 * per module.
 */
export class AutomationRegistrationLifecycle {
  private mustCleanup = false;

  /**
   * Claims the registration. Returns `false`, and the caller registers
   * nothing, while an earlier registration still has to be cleaned up.
   */
  beginRegistration(): boolean {
    if (this.mustCleanup) return false;
    this.mustCleanup = true;
    return true;
  }

  /**
   * Runs `operation` when a registration has to be cleaned up, and returns the
   * errors it collected. The cleanup stays pending until `operation` returns
   * none.
   */
  cleanup(operation: () => unknown[]): unknown[] {
    if (!this.mustCleanup) return [];
    const errors = operation();
    this.mustCleanup = errors.length > 0;
    return errors;
  }

  /** Whether a registration still has to be cleaned up. */
  get isCleanupPending(): boolean {
    return this.mustCleanup;
  }
}
