/**
 * Resolves once the clock moves past `since`. Vue drops an event created in
 * the millisecond its listener was attached, and no user presses a key that soon.
 */
export async function untilClockPasses(
  since: number = Date.now(),
): Promise<void> {
  while (Date.now() <= since) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}
