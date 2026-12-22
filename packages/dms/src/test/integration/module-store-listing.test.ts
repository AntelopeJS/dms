import { expect } from "chai";
import { z } from "zod";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";
import { parseBody } from "../helpers/parse-body";
import { recordNpm } from "../helpers/recording-npm";

const LISTING = "/dms/store/listing";
const INSTALLATIONS = `${LISTING}?view=installation`;
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
/** The first listing waits for `npm view` of each catalog module, which gives up after 30 s. */
const FIRST_LISTING_TIMEOUT_MS = 45_000;

const ListingBody = z.object({
  modules: z.array(z.object({ id: z.string() })),
});

describe("[integration] module store listing", () => {
  beforeEach(resetDatabase);

  it("answers what is installed without running npm, before any lookup is cached (fails when the sidebar's count waits on the registry)", async function () {
    this.timeout(FIRST_LISTING_TIMEOUT_MS);
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    const npm = await recordNpm();
    try {
      const answered = await owner.get(INSTALLATIONS);

      expect(answered.status, JSON.stringify(answered.data)).to.equal(HTTP_OK);
      expect(parseBody(ListingBody, answered).modules).to.not.deep.equal([]);
      expect(await npm.runs()).to.deep.equal([]);
    } finally {
      await npm.restore();
    }
  });

  it("refuses what is installed to a visitor and to a member as it refuses them the listing", async () => {
    const member = authorizedClient((await registerUser()).accessToken);

    for (const caller of [createClient(), member]) {
      const listing = await caller.get(LISTING);
      const installations = await caller.get(INSTALLATIONS);

      expect(installations.status).to.equal(HTTP_FORBIDDEN);
      expect(installations.data).to.deep.equal(listing.data);
    }
  });

  it("store-listing-owners-only (fails when the listing refuses the platform owner, answers them an empty catalog, or serves a visitor)", async function () {
    this.timeout(FIRST_LISTING_TIMEOUT_MS);
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );

    const listed = await owner.get(LISTING);
    const visitor = await createClient().get(LISTING);

    expect(listed.status, JSON.stringify(listed.data)).to.equal(HTTP_OK);
    expect(parseBody(ListingBody, listed).modules).to.not.deep.equal([]);
    expect(visitor.status).to.equal(HTTP_FORBIDDEN);
  });

  it("refuses a caller with no session", async () => {
    const response = await createClient().get(LISTING);

    expect(response.status).to.equal(HTTP_FORBIDDEN);
  });

  it("refuses a signed-in member who is not an owner", async () => {
    const member = authorizedClient((await registerUser()).accessToken);

    const response = await member.get(LISTING);

    expect(response.status).to.equal(HTTP_FORBIDDEN);
  });
});
