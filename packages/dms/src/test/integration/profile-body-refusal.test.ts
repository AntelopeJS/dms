import { expect } from "chai";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const PROFILE = pageRoutePath("/settings/user/profile");
const HTTP_BAD_REQUEST = 400;

describe("[integration] the profile route refusing a body that is not an object", () => {
  beforeEach(resetDatabase);

  it("answers the translation key of a body that is not a JSON object (fails on a route that answers an English sentence the dashboard cannot translate)", async () => {
    const user = await registerUser();
    const response = await authorizedClient(user.accessToken).post(
      `${PROFILE}/`,
      [],
    );

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.equal("$dms.refusals.body.not_an_object");
  });

  it("prefixes the first issue of an invalid profile with its field (fails on a route that answers the bare message and so loses the field the form shows it under)", async () => {
    const user = await registerUser();
    const response = await authorizedClient(user.accessToken).post(
      `${PROFILE}/`,
      { name: "" },
    );

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.match(/^name: \S/);
  });
});
