import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const HTTP_NOT_FOUND = 404;
const MOCKUP_ROUTES = [
  ["get", "/api/mockup"],
  ["get", "/api/mockup/schema"],
  ["get", "/api/studio"],
  ["get", pageRoutePath("/studio", "/pagelayout")],
  ["get", "/api/mockup/kora/staging/connection"],
  ["put", "/api/mockup/kora/staging/connection"],
  ["post", "/api/mockup/kora/staging/connection/secret"],
] as const;

describe("[integration] mockup routes outside development, as a deployed build starts the module", () => {
  beforeEach(resetDatabase);

  it("serves none of the mockup routes nor the Studio's page while studio.staging is off, not even to the platform owner", async () => {
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );

    for (const [method, url] of MOCKUP_ROUTES) {
      const response = await owner.request({ method, url, data: {} });
      expect(response.status, `${method} ${url}`).to.equal(HTTP_NOT_FOUND);
    }
  });
});
