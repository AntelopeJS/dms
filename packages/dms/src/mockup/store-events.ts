import type { MockupAnnotation } from "./annotations";
import type { MockupBuildRun } from "./build-run";
import type { MockupState } from "./model";
import type { PresenceSnapshot } from "./presence";
import {
  diffState,
  type MockupStateDigest,
  type MockupStatePatch,
  stateDigestOf,
} from "./state-patch";

/** What a subscriber to one mockup receives. */
export type MockupEvent =
  | { event: "state"; data: MockupState }
  | { event: "patch"; data: MockupStatePatch }
  | { event: "annotations"; data: { annotations: MockupAnnotation[] } }
  | { event: "build"; data: { run: MockupBuildRun | null } }
  | { event: "presence"; data: PresenceSnapshot };

export type MockupListener = (event: MockupEvent) => void;

/** Who listens to a mockup, and the state it was last sent: a change reaches it as the patch from there. */
export interface Subscriber {
  listener: MockupListener;
  sent: MockupStateDigest;
}

/**
 * Sends each of `subscribers` what `event` says. A new state reaches a
 * subscriber as the patch from the state it was sent last.
 */
export function deliverEvent(
  subscribers: ReadonlySet<Subscriber>,
  event: MockupEvent,
): void {
  if (event.event !== "state") {
    for (const { listener } of subscribers) listener(event);
    return;
  }
  const next = stateDigestOf(event.data);
  for (const subscriber of subscribers) {
    const data = diffState(subscriber.sent, next);
    subscriber.sent = next;
    subscriber.listener({ event: "patch", data });
  }
}
