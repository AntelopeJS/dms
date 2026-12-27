import { expect } from "chai";
import { ConsumedNonces } from "../../routes/oauth";

const TTL_MS = 1000;
const MAX = 2;

describe("[unit] oauth consumed nonces", () => {
  it("consumes a nonce once for as long as its state lives", () => {
    const nonces = new ConsumedNonces(TTL_MS, MAX);
    expect(nonces.consume("a", 0)).to.equal("consumed");
    expect(nonces.consume("a", TTL_MS - 1)).to.equal("already_consumed");
  });

  it("takes no other nonce once full, and forgets none early (fails when the oldest one makes room)", () => {
    const nonces = new ConsumedNonces(TTL_MS, MAX);
    nonces.consume("a", 0);
    nonces.consume("b", 1);

    expect(nonces.consume("c", 2)).to.equal("full");
    expect(nonces.consume("a", 2)).to.equal("already_consumed");
    expect(nonces.consume("b", 2)).to.equal("already_consumed");
  });

  it("makes room as the nonces end", () => {
    const nonces = new ConsumedNonces(TTL_MS, MAX);
    nonces.consume("a", 0);
    nonces.consume("b", 1);

    expect(nonces.consume("c", TTL_MS)).to.equal("consumed");
    expect(nonces.consume("d", TTL_MS)).to.equal("full");
  });
});
