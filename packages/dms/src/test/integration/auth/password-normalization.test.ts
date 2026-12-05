import { expect } from "chai";
import { registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { createClient } from "../../helpers/http";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const TEST_TIMEOUT_MS = 20_000;
const COMPOSED_PASSWORD = "Caf\u00e9-Passw0rd!";
const DECOMPOSED_PASSWORD = "Cafe\u0301-Passw0rd!";

async function signInStatus(email: string, password: string) {
  const response = await createClient().post("/api/auth/login", {
    email,
    password,
  });
  return response.status;
}

describe("[integration] auth/password Unicode normalization", function () {
  this.timeout(TEST_TIMEOUT_MS);

  beforeEach(resetDatabase);

  it("signs in with the composed form of a password chosen in the decomposed form", async () => {
    const { email } = await registerUser({ password: DECOMPOSED_PASSWORD });

    expect(await signInStatus(email, COMPOSED_PASSWORD)).to.equal(HTTP_OK);
    expect(await signInStatus(email, DECOMPOSED_PASSWORD)).to.equal(HTTP_OK);
  });

  it("signs in with the decomposed form of a password chosen in the composed form", async () => {
    const { email } = await registerUser({ password: COMPOSED_PASSWORD });

    expect(await signInStatus(email, DECOMPOSED_PASSWORD)).to.equal(HTTP_OK);
    expect(await signInStatus(email, "Cafe-Passw0rd!")).to.equal(
      HTTP_UNAUTHORIZED,
    );
  });
});
