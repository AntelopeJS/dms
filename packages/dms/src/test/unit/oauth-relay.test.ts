import { expect } from "chai";
import { assertOAuthRelay, deriveOAuthRelaySecret } from "../../routes/oauth";
import { expectHttpRefusal } from "../helpers/http-rejection";

const HTTP_UNAUTHORIZED = 401;
const RELAY_REQUIRED = "error.oauth.relay_required";

describe("[unit] oauth relay", () => {
  it("derives a stable secret bound to the instance", () => {
    expect(deriveOAuthRelaySecret()).to.equal(deriveOAuthRelaySecret());
    expect(deriveOAuthRelaySecret()).to.have.length.greaterThan(0);
  });

  it("accepts the derived secret", () => {
    expect(() => assertOAuthRelay(deriveOAuthRelaySecret())).to.not.throw();
  });

  it("refuses a missing header", () => {
    expectHttpRefusal(
      () => assertOAuthRelay(undefined),
      HTTP_UNAUTHORIZED,
      RELAY_REQUIRED,
    );
  });

  it("refuses an empty header", () => {
    expectHttpRefusal(
      () => assertOAuthRelay(""),
      HTTP_UNAUTHORIZED,
      RELAY_REQUIRED,
    );
  });

  it("refuses a wrong secret", () => {
    expectHttpRefusal(
      () => assertOAuthRelay("not-the-relay-secret"),
      HTTP_UNAUTHORIZED,
      RELAY_REQUIRED,
    );
  });

  it("never derives the raw instance secret", () => {
    expect(deriveOAuthRelaySecret()).to.not.contain(
      "test-jwt-secret-of-at-least-32-bytes",
    );
  });
});
