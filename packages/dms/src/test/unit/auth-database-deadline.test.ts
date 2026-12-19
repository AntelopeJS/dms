import { expect } from "chai";
import { MongoClient } from "mongodb";
import {
  AUTH_DATABASE_DEADLINE_MS,
  readBeforeDeadline,
} from "../../implementations/dms-auth/services";

const STALL_PAST_DEADLINE_MS = 1000;

function stallEventLoop(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

describe("[unit] auth database deadline", () => {
  let client: MongoClient;

  before(async () => {
    const url = process.env.TEST_MONGO_URL;
    if (!url) throw new Error("TEST_MONGO_URL is not set");
    client = await MongoClient.connect(url);
  });

  after(async () => {
    await client.close();
  });

  it("answers a read that an event-loop stall longer than the deadline held up, and the next one too (fails on a wall-clock deadline, which answers 503 and keeps refusing)", async () => {
    const ping = () => client.db("admin").command({ ping: 1 });

    const stalled = readBeforeDeadline(ping);
    stallEventLoop(AUTH_DATABASE_DEADLINE_MS + STALL_PAST_DEADLINE_MS);

    expect(await stalled).to.include({ ok: 1 });
    expect(await readBeforeDeadline(ping)).to.include({ ok: 1 });
  });
});
