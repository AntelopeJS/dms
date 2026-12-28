import { expect } from "chai";
import {
  EVERY_TENANT,
  InMemoryBroker,
  type KvStore,
  PresenceTracker,
} from "../../../realtime";
import { createKv } from "../../helpers/kv-store";

const TOPIC = "presence-ended:orders";
const ROW = "row-1";
const ADA = { actor: { id: "ada" } };

/** A store whose removals wait until the test lets them go on, as a slow Redis does. */
function slowRemovals() {
  const kv = createKv();
  let letGo = (): void => undefined;
  const answered = new Promise<void>((resolve) => (letGo = resolve));
  return {
    kv: {
      ...kv,
      hdel: async (hash, fields) => {
        await answered;
        await kv.hdel(hash, fields);
      },
    } satisfies KvStore,
    letGo,
  };
}

describe("[unit] realtime — presence of a session that ends while it opens a row", () => {
  it("leaves the row free once the tab is gone (fails when the entry is stored after the session's end looked for it)", async () => {
    const { kv, letGo } = slowRemovals();
    const tracker = new PresenceTracker(new InMemoryBroker(), "me", kv);
    await tracker.acquire("first-tab", TOPIC, ROW, ADA);

    const opening = tracker.acquire("second-tab", TOPIC, ROW, ADA);
    const ending = tracker.releaseAllForSession("second-tab");
    letGo();
    await Promise.all([opening, ending]);

    expect(await tracker.snapshotForTopic(TOPIC, EVERY_TENANT)).to.deep.equal(
      [],
    );
  });

  it("tells viewers nothing after the row is free (fails when the opening is announced after the release)", async () => {
    const { kv, letGo } = slowRemovals();
    const broker = new InMemoryBroker();
    const seen: string[] = [];
    broker.subscribe(TOPIC, (event) => seen.push(event.type));
    const tracker = new PresenceTracker(broker, "me", kv);

    const opening = tracker.acquire("tab", TOPIC, ROW, ADA);
    const ending = tracker.releaseAllForSession("tab");
    letGo();
    await Promise.all([opening, ending]);

    expect(seen.at(-1)).to.equal("released");
  });
});
