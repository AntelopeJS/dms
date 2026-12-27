import { mock } from "node:test";
import { expect } from "chai";
import {
  EVERY_TENANT,
  HEARTBEAT_REFRESH_MS,
  InMemoryBroker,
  type KvStore,
  listLiveInstanceIds,
  PresenceTracker,
  startHeartbeat,
} from "../../../realtime";
import { createKv } from "../../helpers/kv-store";

const TOPIC = "presence-sweep:orders";
const BEATS_IN_TWO_MINUTES = 6;

const turnOfLoop = () => new Promise((resolve) => setImmediate(resolve));

/** Lets every beat of two minutes run, one after the other. */
async function twoMinutesLater(): Promise<void> {
  for (let beat = 0; beat < BEATS_IN_TWO_MINUTES; beat++) {
    mock.timers.tick(HEARTBEAT_REFRESH_MS);
    await turnOfLoop();
  }
}

function replica(kv: KvStore, instanceId: string) {
  const tracker = new PresenceTracker(new InMemoryBroker(), instanceId, kv);
  return {
    tracker,
    start: () =>
      startHeartbeat(kv, instanceId, () =>
        tracker.sweepStaleInstances(() => listLiveInstanceIds(kv)),
      ),
    open: (rowId: string) =>
      tracker.acquire(`session-${rowId}`, TOPIC, rowId, {
        actor: { id: "ada", displayName: "Ada" },
      }),
    heldRows: async () =>
      (await tracker.snapshotForTopic(TOPIC, EVERY_TENANT)).map(
        ({ rowId }) => rowId,
      ),
  };
}

describe("[unit] realtime presence of a killed replica", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setInterval", "Date"] }));
  afterEach(() => mock.timers.reset());

  it("frees its rows once its key expired, although every replica started before (fails when only a start sweeps)", async () => {
    const kv = createKv();
    const killed = replica(kv, "killed");
    await kv.setex("dms:realtime:instance:killed", 60, "1");
    await killed.open("row-of-killed");
    const live = replica(kv, "live");
    const stop = await live.start();
    await live.open("row-of-live");
    expect(await live.heldRows()).to.have.members([
      "row-of-killed",
      "row-of-live",
    ]);

    await twoMinutesLater();

    expect(await live.heldRows()).to.deep.equal(["row-of-live"]);
    await stop();
  });

  it("keeps the row of a replica that starts during a sweep (fails when the live replicas are read before the rows)", async () => {
    const kv = createKv();
    const late = replica(kv, "late");
    const { scan } = kv;
    kv.scan = async (pattern) => {
      const found = await scan(pattern);
      if ((await late.heldRows()).length === 0) {
        await kv.setex("dms:realtime:instance:late", 60, "1");
        await late.open("row-of-late");
      }
      return pattern.includes("presence") ? scan(pattern) : found;
    };

    const stop = await replica(kv, "live").start();

    expect(await late.heldRows()).to.deep.equal(["row-of-late"]);
    await stop();
  });

  it("counts as live again after Redis was down at its start (fails when the first refused beat ends the heartbeat)", async () => {
    const kv = createKv();
    const { setex } = kv;
    kv.setex = async () => {
      throw new Error("Redis is down");
    };
    const stop = await replica(kv, "early").start();
    kv.setex = setex;

    await twoMinutesLater();

    expect([...(await listLiveInstanceIds(kv))]).to.deep.equal(["early"]);
    await stop();
  });
});
