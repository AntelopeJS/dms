import { setTimeout as delay } from "node:timers/promises";
import { expect } from "chai";
import { createSlots } from "../../../utils/slots/index";

const WAIT_MS = 50;

class Busy extends Error {}

function slots(waiting: number) {
  return createSlots(
    { running: 1, waiting, waitMs: WAIT_MS },
    () => new Busy(),
  );
}

/** Whether taking a slot was refused as busy. */
async function refusedBusy(taken: Promise<void>): Promise<boolean> {
  try {
    await taken;
    return false;
  } catch (error: unknown) {
    if (error instanceof Busy) return true;
    throw error;
  }
}

describe("[unit] utils/slots", () => {
  it("refuses a caller at once when every slot is held and the queue is full", async () => {
    const gate = slots(1);
    await gate.take();
    const queued = gate.take();
    expect(await refusedBusy(gate.take())).to.equal(true);
    gate.release();
    await queued;
  });

  it("refuses a caller that does not wait at once when every slot is held, however empty the queue (fails if it queues, so its wait measures how long the holders keep their slots)", async () => {
    const gate = slots(1);
    await gate.take();
    const started = Date.now();
    expect(await refusedBusy(gate.take(false))).to.equal(true);
    expect(Date.now() - started).to.be.lessThan(WAIT_MS);
    gate.release();
    expect(await refusedBusy(gate.take(false))).to.equal(false);
  });

  it("refuses a queued caller once its wait reaches the deadline, and frees its place", async () => {
    const gate = slots(1);
    await gate.take();
    const started = Date.now();
    expect(await refusedBusy(gate.take())).to.equal(true);
    expect(Date.now() - started).to.be.at.least(WAIT_MS - 5);
    const next = gate.take();
    gate.release();
    expect(await refusedBusy(next)).to.equal(false);
  });

  it("lets a queued caller leave when its signal aborts, and gives its place to the next (fails when an aborted caller still gets the slot)", async () => {
    const gate = slots(2);
    await gate.take();
    const controller = new AbortController();
    const left = gate.take(true, controller.signal).then(
      () => "taken",
      (error: unknown) => error,
    );
    const next = gate.take();
    controller.abort("stopped");
    gate.release();

    expect(await left).to.equal("stopped");
    expect(await refusedBusy(next)).to.equal(false);
    expect(
      await gate.take(true, controller.signal).catch((error: unknown) => error),
    ).to.equal("stopped");
  });

  it("hands a released slot to the callers in the order they came", async () => {
    const gate = slots(2);
    await gate.take();
    const order: string[] = [];
    const first = gate.take().then(() => order.push("first"));
    const second = gate.take().then(() => order.push("second"));
    gate.release();
    await first;
    gate.release();
    await second;
    expect(order).to.deep.equal(["first", "second"]);
  });

  it("lets a caller through at once while a slot is free", async () => {
    const gate = slots(0);
    const taken = await Promise.race([
      gate.take().then(() => "taken"),
      delay(WAIT_MS).then(() => "waited"),
    ]);
    expect(taken).to.equal("taken");
  });
});
