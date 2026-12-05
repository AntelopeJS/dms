import { expect } from "chai";
import { CallLimiter } from "../../../mcp/rate-limit";

const BURST = 3;
const PER_SECOND = 2;

function limiter(maxKeys = 10): CallLimiter {
  return new CallLimiter({ burst: BURST, perSecond: PER_SECOND, maxKeys });
}

function takeAll(calls: CallLimiter, key: string, now: number): number[] {
  return Array.from({ length: BURST + 1 }, () => calls.take(key, now));
}

describe("[unit] mcp member call limiter", () => {
  it("allows a burst, then answers how long until the next call", () => {
    expect(takeAll(limiter(), "a", 0)).to.deep.equal([0, 0, 0, 500]);
  });

  it("earns calls back over time, never past the burst", () => {
    const calls = limiter();
    takeAll(calls, "a", 0);
    expect(calls.take("a", 500)).to.equal(0);
    expect(calls.take("a", 500)).to.equal(500);
    expect(takeAll(calls, "a", 60_000)).to.deep.equal([0, 0, 0, 500]);
  });

  it("keeps each key's budget apart", () => {
    const calls = limiter();
    takeAll(calls, "a", 0);
    expect(calls.take("b", 0)).to.equal(0);
  });

  it("forgets the key used least recently past its key limit, which starts a full bucket again", () => {
    const calls = limiter(1);
    takeAll(calls, "a", 0);
    calls.take("b", 0);
    expect(calls.take("a", 0)).to.equal(0);
  });
});
