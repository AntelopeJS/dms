/**
 * A DMS route refused, nothing was found under the name given, or the request
 * asks what the table cannot answer. `detail` tells the agent what to do
 * instead.
 */
export class DataRefusal extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    readonly detail?: string,
  ) {
    super(reason);
  }
}
