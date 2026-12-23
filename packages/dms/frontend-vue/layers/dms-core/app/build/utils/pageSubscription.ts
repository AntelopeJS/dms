import { isNumber, isString } from "../../utils/type-check";
import { isRecord } from "./record";

/** @internal */
export interface PageSubscription {
  topics: string[];
  changedAgo: ReadonlyMap<string, number>;
}

/** @internal */
export const NO_SUBSCRIPTION: PageSubscription = {
  topics: [],
  changedAgo: new Map(),
};

/** @internal */
export async function readSubscription(
  response: Response,
): Promise<PageSubscription> {
  let answer: unknown;
  try {
    answer = await response.json();
  } catch {
    return NO_SUBSCRIPTION;
  }
  if (!isRecord(answer) || !Array.isArray(answer.topics)) {
    return NO_SUBSCRIPTION;
  }
  const changedAgo = new Map<string, number>();
  if (isRecord(answer.changedAgo)) {
    for (const [topic, ago] of Object.entries(answer.changedAgo)) {
      if (isNumber(ago)) changedAgo.set(topic, ago);
    }
  }
  return {
    topics: answer.topics.filter((topic): topic is string => isString(topic)),
    changedAgo,
  };
}

const AGE_WHEN_UNKNOWN_MS = 0;

const changedAt = new Map<string, number>();

/** @internal */
export function recordTopicEvent(topic: string): void {
  changedAt.set(topic, Date.now());
}

/** @internal */
export function recordTopicChanges({
  topics,
  changedAgo,
}: PageSubscription): void {
  const now = Date.now();
  const receivedBeforeAnswer = new Map(changedAt);
  changedAt.clear();
  for (const topic of topics) {
    const age = changedAgo.get(topic) ?? AGE_WHEN_UNKNOWN_MS;
    changedAt.set(
      topic,
      Math.max(now - age, receivedBeforeAnswer.get(topic) ?? 0),
    );
  }
}

/** @internal */
export function hasChangedSince(topic: string, time: number): boolean {
  return (changedAt.get(topic) ?? Infinity) > time;
}
