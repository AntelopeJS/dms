import { listAnnotations, type MockupAnnotation } from "./annotations";
import { type MockupBuildRun, readBuildRun } from "./build-run";
import type { MockupDrawing } from "./drawing-state";
import type { MockupName, MockupState } from "./model";
import { listQuestions, type QuestionList } from "./questions";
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
  | { event: "questions"; data: QuestionList }
  | { event: "presence"; data: PresenceSnapshot }
  | { event: "drawing"; data: MockupDrawing };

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

/** The `annotations` event of `name`: its notes, each where its block is now. */
export async function annotationsEvent(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupEvent> {
  const annotations = await listAnnotations(name, mockupsDir);
  return { event: "annotations", data: { annotations: annotations ?? [] } };
}

/** The `build` event of `name`: its run, `null` when there is none. */
export async function buildEvent(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupEvent> {
  const run = await readBuildRun(mockupsDir, name);
  return { event: "build", data: { run: run ?? null } };
}

/** The `questions` event of `name`: its questions, and the files of them this DMS cannot read. */
export async function questionsEvent(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupEvent> {
  const list = await listQuestions(name, mockupsDir);
  return {
    event: "questions",
    data: list ?? { questions: [], unreadable: [] },
  };
}
