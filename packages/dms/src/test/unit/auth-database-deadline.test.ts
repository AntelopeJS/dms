import { expect } from "chai";
import {
  AUTH_DATABASE_DEADLINE_MS,
  readBeforeDeadline,
} from "../../implementations/dms-auth/services";
import { getClient } from "../helpers/db";

const STALL_PAST_DEADLINE_MS = 1000;

function stallEventLoop(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

describe("[unit] auth database deadline", () => {
  it("answers a read that an event-loop stall longer than the deadline held up, and the next one too (fails on a wall-clock deadline, which answers 503 and keeps refusing)", async () => {
    const client = await getClient();
    const ping = () => client.db("admin").command({ ping: 1 });

    const stalled = readBeforeDeadline(ping);
    stallEventLoop(AUTH_DATABASE_DEADLINE_MS + STALL_PAST_DEADLINE_MS);

    expect(await stalled).to.include({ ok: 1 });
    expect(await readBeforeDeadline(ping)).to.include({ ok: 1 });
  });
});
