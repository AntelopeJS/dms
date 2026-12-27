import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { sign } from "jsonwebtoken";
import { authorizedClient, registerUser } from "../helpers/auth";
import { createClient } from "../helpers/http";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const SESSION_EXPIRED_ERROR = "error.session_expired";
const FOREIGN_SECRET = "not-the-dms-secret";

interface RouteEntry {
  fullSlug: string;
  hasAccess?: boolean;
  publicAccess?: boolean;
}

interface SiteLayoutResponse {
  siteLayout: { pages: Record<string, RouteEntry> };
}

function rejectedToken(): string {
  return sign(
    { id: "missing-user", tenantId: "default", purpose: "access" },
    FOREIGN_SECRET,
  );
}

async function findPage(
  client: AxiosInstance,
  matches: (route: RouteEntry) => boolean,
): Promise<string> {
  const response = await client.get<SiteLayoutResponse>("/dms/sitelayout");
  const route = Object.values(response.data.siteLayout.pages).find(matches);
  if (!route) throw new Error("no registered page matches");
  return route.fullSlug;
}

function fetchPage(client: AxiosInstance, path: string) {
  return client.get("/dms/page", { params: { path, shared: "false" } });
}

describe("[integration] dms page with a stale session", () => {
  let anonymous: AxiosInstance;
  let privatePath: string;
  let publicPath: string;

  before(async () => {
    anonymous = createClient();
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    privatePath = await findPage(
      owner,
      (route) => route.hasAccess === true && !route.publicAccess,
    );
    publicPath = await findPage(anonymous, (route) => !!route.publicAccess);
  });

  it("leaves the pages it cannot open out of the anonymous site layout", async () => {
    const response = await anonymous.get<SiteLayoutResponse>("/dms/sitelayout");
    const slugs = Object.keys(response.data.siteLayout.pages);
    expect(slugs).to.include(publicPath);
    expect(slugs).not.to.include(privatePath);
  });

  it("keeps serving a denied private page to an anonymous visitor", async () => {
    const response = await fetchPage(anonymous, privatePath);
    expect(response.status).to.equal(HTTP_OK);
    expect(response.data.route.hasAccess).to.equal(false);
  });

  it("answers 401 when a rejected bearer is what denies the page", async () => {
    const response = await fetchPage(
      authorizedClient(rejectedToken()),
      privatePath,
    );
    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
    expect(response.data).to.equal(SESSION_EXPIRED_ERROR);
  });

  it("answers 401 for a bearer that is not a token at all", async () => {
    const response = await fetchPage(authorizedClient("garbage"), privatePath);
    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("still serves a public page to a rejected bearer", async () => {
    const response = await fetchPage(
      authorizedClient(rejectedToken()),
      publicPath,
    );
    expect(response.status).to.equal(HTTP_OK);
  });

  it("answers 401 at a homepage no page serves (fails when the empty homepage is answered before the session is checked)", async () => {
    const stale = await fetchPage(authorizedClient(rejectedToken()), "/");
    expect(stale.status).to.equal(HTTP_UNAUTHORIZED);
    expect(stale.data).to.equal(SESSION_EXPIRED_ERROR);
    expect((await fetchPage(anonymous, "/")).status).to.equal(HTTP_OK);
  });
});
