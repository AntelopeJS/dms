import { expect } from "chai";
import { createClient } from "../helpers/http";
import { hasOnboarded, seedUnclaimedInstance } from "../helpers/onboarding";

const HTTP_BAD_REQUEST = 400;

describe("[integration] onboarding register validation", () => {
  beforeEach(() => seedUnclaimedInstance());
  after(() => seedUnclaimedInstance());

  it("answers 400 with the first invalid field and its translation key, and creates nobody (fails on a route that answers zod's issue list, or a bare key that loses the field)", async () => {
    const response = await createClient().post("/api/onboarding/register", {
      email: "not-an-email",
      firstName: "",
      lastName: "E",
      password: "WizardPass1!",
    });

    expect(response.status, JSON.stringify(response.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(response.data).to.deep.equal({
      field: "email",
      message: "$dms.field_errors.invalid_email",
    });
    expect(await hasOnboarded()).to.equal(false);
  });
});
