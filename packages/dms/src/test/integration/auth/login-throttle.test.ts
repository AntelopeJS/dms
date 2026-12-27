import { GetModel } from "@antelopejs/interface-database-decorators";
import { User } from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import { getAuthConfig } from "../../../config";
import { SignInAttemptsModel } from "../../../db/models";
import { registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { createClient } from "../../helpers/http";
import { spendClientTries } from "../../helpers/login-tries";
import { takeLoginTry } from "../../../utils";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const FAILURES_PER_ACCOUNT = 10;
const FAILURES_PER_CLIENT = 50;
const WRONG_PASSWORD = "Wrong-password-1";
const STORED_FAILURES = 30;
const BURST_THRESHOLD = 5;
const WINDOW_MS = 15 * 60 * 1000;
const SIGN_IN_SERIES_TIMEOUT_MS = 30_000;

let counter = 0;
const next = () => (counter += 1);
const freshEmail = () => `throttle-${Date.now()}-${next()}@test.local`;
const freshClient = () => `203.0.113.${next()}`;

async function signIn(email: string, password: string, client: string) {
  const response = await createClient().post(
    "/api/auth/login",
    { email, password },
    { headers: { "x-forwarded-for": client } },
  );
  return response.status;
}

function trustOneProxyInSuite(): void {
  let previousProxies: number | undefined;

  before(() => {
    previousProxies = getAuthConfig().trustedProxies;
    getAuthConfig().trustedProxies = 1;
  });

  after(() => {
    getAuthConfig().trustedProxies = previousProxies;
  });
}

/** Holds the password checks that start from now on, until `release`. */
function holdPasswordChecks() {
  const started = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  Object.defineProperty(User.prototype, "testHashAsync", {
    configurable: true,
    async value(this: User, field: "password", password: string) {
      started.resolve();
      await released.promise;
      return this.testHash(field, password);
    },
  });
  return {
    started: started.promise,
    release: () => {
      Reflect.deleteProperty(User.prototype, "testHashAsync");
      released.resolve();
    },
  };
}

describe("[integration] auth/login tries made at once", function () {
  this.timeout(SIGN_IN_SERIES_TIMEOUT_MS);

  let client: string;

  trustOneProxyInSuite();

  beforeEach(async () => {
    await resetDatabase();
    client = freshClient();
  });

  it("counts the tries of one burst before it checks any password (fails when a try is counted once its password is checked)", async () => {
    const user = await registerUser();
    const wrong = await Promise.all(
      Array.from({ length: FAILURES_PER_ACCOUNT * 3 }, () =>
        signIn(user.email, WRONG_PASSWORD, client),
      ),
    );

    expect(
      wrong.filter((status) => status === HTTP_UNAUTHORIZED),
    ).to.have.length(FAILURES_PER_ACCOUNT);
    expect(await signIn(user.email, user.password, client)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
  });

  it("signs in with a right password whose try was taken in time, though wrong ones spend the rest meanwhile (fails when the limit is checked again after the password)", async () => {
    const user = await registerUser();
    const checks = holdPasswordChecks();
    const right = signIn(user.email, user.password, client);
    try {
      await checks.started;
      for (let taken = 1; taken < FAILURES_PER_ACCOUNT; taken++) {
        takeLoginTry({ email: user.email, ip: client });
      }
      expect(await signIn(user.email, user.password, client)).to.equal(
        HTTP_TOO_MANY_REQUESTS,
      );
    } finally {
      checks.release();
    }
    expect(await right).to.equal(HTTP_OK);
  });

  it("does not count a right password against its client address", async () => {
    const user = await registerUser();
    spendClientTries(client, FAILURES_PER_CLIENT - 1);

    expect(await signIn(user.email, user.password, client)).to.equal(HTTP_OK);
    expect(await signIn(user.email, user.password, client)).to.equal(HTTP_OK);
    expect(await signIn(user.email, WRONG_PASSWORD, client)).to.equal(
      HTTP_UNAUTHORIZED,
    );
    expect(await signIn(user.email, user.password, client)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
  });
});

describe("[integration] auth/login throttle", function () {
  this.timeout(SIGN_IN_SERIES_TIMEOUT_MS);

  let client: string;

  trustOneProxyInSuite();

  beforeEach(async () => {
    await resetDatabase();
    client = freshClient();
  });

  it("refuses a device the account does not know the right password after too many wrong ones", async () => {
    const user = await registerUser();
    for (let attempt = 0; attempt < FAILURES_PER_ACCOUNT; attempt++) {
      expect(await signIn(user.email, WRONG_PASSWORD, client)).to.equal(
        HTTP_UNAUTHORIZED,
      );
    }
    expect(await signIn(user.email, user.password, client)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
  });

  it("throttles an unknown address the same, telling nothing of its existence", async () => {
    const email = freshEmail();
    for (let attempt = 0; attempt < FAILURES_PER_ACCOUNT; attempt++) {
      expect(await signIn(email, WRONG_PASSWORD, client)).to.equal(
        HTTP_UNAUTHORIZED,
      );
    }
    expect(await signIn(email, WRONG_PASSWORD, client)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
  });

  it("forgets an account's failures once it signs in", async () => {
    const user = await registerUser();
    for (let attempt = 0; attempt < FAILURES_PER_ACCOUNT - 1; attempt++) {
      await signIn(user.email, WRONG_PASSWORD, client);
    }
    expect(await signIn(user.email, user.password, client)).to.equal(HTTP_OK);
    expect(await signIn(user.email, WRONG_PASSWORD, client)).to.equal(
      HTTP_UNAUTHORIZED,
    );
  });

  describe("per client address", () => {
    it("refuses a client that failed too often, whichever accounts it tried", async () => {
      for (let attempt = 0; attempt < FAILURES_PER_CLIENT; attempt++) {
        await signIn(freshEmail(), WRONG_PASSWORD, client);
      }
      const user = await registerUser();
      expect(await signIn(user.email, user.password, client)).to.equal(
        HTTP_TOO_MANY_REQUESTS,
      );
      expect(await signIn(user.email, user.password, freshClient())).to.equal(
        HTTP_OK,
      );
    });
  });

  it("counts the addresses of one IPv6 network as one client", async () => {
    const network = `2001:db8:0:${next()}`;
    for (let attempt = 0; attempt < FAILURES_PER_CLIENT; attempt++) {
      spendClientTries(`${network}::${attempt + 1}`, 1);
    }
    const user = await registerUser();
    expect(await signIn(user.email, user.password, `${network}::ff`)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
    expect(
      await signIn(user.email, user.password, `2001:db8:1:${next()}::1`),
    ).to.equal(HTTP_OK);
  });

  it("reads a bounded burst however many failures are stored", async () => {
    const user = await registerUser();
    const attempts = GetModel(SignInAttemptsModel);
    const now = new Date();
    for (let stored = 0; stored < STORED_FAILURES; stored++) {
      await attempts.recordFailure(user.userId, now);
    }
    const since = new Date(now.getTime() - WINDOW_MS);
    expect(
      await attempts.listBurst(user.userId, since, BURST_THRESHOLD),
    ).to.have.length(BURST_THRESHOLD);
    await attempts.claimAlert(user.userId, "burst", now);
    const burst = await attempts.listBurst(user.userId, since, BURST_THRESHOLD);
    expect(burst.filter((row) => row.kind === "alerted")).to.have.length(1);
    expect(burst).to.have.length(BURST_THRESHOLD + 1);
  });

  describe("behind a platform client IP header", () => {
    before(() => {
      getAuthConfig().clientIpHeader = "X-Client-IP";
    });

    after(() => {
      delete getAuthConfig().clientIpHeader;
    });

    async function signInAs(email: string, password: string, ip: string) {
      const response = await createClient().post(
        "/api/auth/login",
        { email, password },

        { headers: { "x-client-ip": ip, "x-forwarded-for": "198.51.100.1" } },
      );
      return response.status;
    }

    it("locks the client the header names and no other", async () => {
      const locked = `198.18.0.${next()}`;
      for (let attempt = 0; attempt < FAILURES_PER_CLIENT; attempt++) {
        await signInAs(freshEmail(), WRONG_PASSWORD, locked);
      }
      const user = await registerUser();
      expect(await signInAs(user.email, user.password, locked)).to.equal(
        HTTP_TOO_MANY_REQUESTS,
      );
      expect(
        await signInAs(user.email, user.password, `198.18.1.${next()}`),
      ).to.equal(HTTP_OK);
    });
  });
});
