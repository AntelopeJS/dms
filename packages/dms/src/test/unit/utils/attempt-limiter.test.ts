import { expect } from "chai";
import { AttemptLimiter } from "../../../utils";

const LIMIT = 3;
const WINDOW_MS = 1000;
const MAX_KEYS = 2;
const MANY_KEYS = 100;

function failTimes(limiter: AttemptLimiter, key: string, count: number) {
  for (let failure = 0; failure < count; failure++) {
    limiter.take(key, 0);
  }
}

describe("[unit] utils/attempt-limiter", () => {
  it("blocks a key once it reached its limit within the window", () => {
    const limiter = new AttemptLimiter(LIMIT, WINDOW_MS, MAX_KEYS);
    failTimes(limiter, "a", LIMIT - 1);
    expect(limiter.isBlocked("a", 0)).to.equal(false);
    limiter.take("a", 0);
    expect(limiter.isBlocked("a", 0)).to.equal(true);
    expect(limiter.isBlocked("b", 0)).to.equal(false);
  });

  it("lets the key in again once its window ended", () => {
    const limiter = new AttemptLimiter(LIMIT, WINDOW_MS, MAX_KEYS);
    failTimes(limiter, "a", LIMIT);
    expect(limiter.isBlocked("a", WINDOW_MS - 1)).to.equal(true);
    expect(limiter.isBlocked("a", WINDOW_MS)).to.equal(false);
  });

  it("forgets a key that was reset", () => {
    const limiter = new AttemptLimiter(LIMIT, WINDOW_MS, MAX_KEYS);
    failTimes(limiter, "a", LIMIT);
    limiter.reset("a");
    expect(limiter.isBlocked("a", 0)).to.equal(false);
  });

  it("keeps the count of a key however many others come after it", () => {
    const limiter = new AttemptLimiter(LIMIT, WINDOW_MS, MAX_KEYS);
    failTimes(limiter, "blocked", LIMIT);
    failTimes(limiter, "one left", LIMIT - 1);
    for (let other = 0; other < MANY_KEYS; other++) {
      limiter.take(`other-${other}`, 0);
    }

    expect(limiter.isBlocked("blocked", 0)).to.equal(true);
    limiter.take("one left", 0);
    expect(limiter.isBlocked("one left", 0)).to.equal(true);
  });

  it("still limits a key that comes once it is full, until its window ends", () => {
    const limiter = new AttemptLimiter(LIMIT, WINDOW_MS, MAX_KEYS);
    for (const key of ["a", "b"]) failTimes(limiter, key, LIMIT);

    failTimes(limiter, "late", LIMIT);

    expect(limiter.isBlocked("late", 0)).to.equal(true);
    expect(limiter.isBlocked("late", WINDOW_MS)).to.equal(false);
  });

  it("takes back only the try of a key that proved itself in a shared window", () => {
    const limiter = new AttemptLimiter(LIMIT, WINDOW_MS, 1);
    limiter.take("first", 0);
    failTimes(limiter, "guessed", LIMIT - 1);

    limiter.take("proved", 0);
    limiter.reset("proved");

    expect(limiter.isBlocked("guessed", 0)).to.equal(false);
    limiter.take("guessed", 0);
    expect(limiter.isBlocked("guessed", 0)).to.equal(true);
  });
});
