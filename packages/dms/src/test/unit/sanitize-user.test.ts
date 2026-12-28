import { expect } from "chai";
import { getAuthConfig } from "../../config";
import { sanitizeUser } from "../../implementations/dms-auth";
import { userFixture } from "../helpers/user-fixture";

describe("[unit] dms-auth — sanitizeUser", () => {
  const { userSensitiveKeys } = getAuthConfig();

  afterEach(() => {
    getAuthConfig().userSensitiveKeys = userSensitiveKeys;
  });

  it("drops the authenticator secrets and its last accepted step", () => {
    const user = userFixture({
      _id: "sanitize-user",
      email: "sanitize@example.com",
      twoFactorSecret: "confirmed-secret",
      twoFactorPendingSecret: "pending-secret",
      twoFactorTotpLastStep: 59_000_000,
    });

    const sanitized = sanitizeUser(user);

    expect(sanitized).to.not.have.property("twoFactorSecret");
    expect(sanitized).to.not.have.property("twoFactorPendingSecret");
    expect(sanitized).to.not.have.property("twoFactorTotpLastStep");
    expect(sanitized.email).to.equal("sanitize@example.com");
  });

  it("drops a dotted key from the answer and keeps it on the caller's row (fails when the nested object is shared)", () => {
    getAuthConfig().userSensitiveKeys = [
      "profile.keys.secret",
      "devices.0.token",
    ];
    const nested = () => ({
      profile: { city: "Paris", keys: { secret: "kept", public: "shown" } },
      devices: [{ token: "kept", name: "Laptop" }],
    });
    const user = Object.assign(
      userFixture({ _id: "nested-user", email: "nested@example.com" }),
      nested(),
    );

    expect(sanitizeUser(user)).to.deep.include({
      profile: { city: "Paris", keys: { public: "shown" } },
      devices: [{ name: "Laptop" }],
    });
    expect(user).to.deep.include(nested());
  });
});
