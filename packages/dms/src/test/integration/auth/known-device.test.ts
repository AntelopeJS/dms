import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import { z } from "zod";
import { getAuthConfig } from "../../../config";
import {
  authorizedClient,
  parseAuthBody,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { createClient } from "../../helpers/http";
import { spendClientTries } from "../../helpers/login-tries";
import { parseBody } from "../../helpers/parse-body";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const TRIES_PER_ACCOUNT = 10;
const TRIES_PER_CLIENT = 50;
const WRONG_PASSWORD = "Wrong-password-1";
const NEW_PASSWORD = "Recovered26!";
const SERIES_TIMEOUT_MS = 30_000;

const DeviceAnswer = z.object({ device_token: z.string() });

let counter = 0;
const freshClient = () => `198.51.100.${(counter += 1)}`;

function signIn(
  email: string,
  password: string,
  from: { client: string; deviceToken?: string },
) {
  return createClient().post<unknown>(
    "/api/auth/login",
    {
      email,
      password,
      ...(from.deviceToken && { device_tokens: [from.deviceToken] }),
    },
    { headers: { "x-forwarded-for": from.client } },
  );
}

/** Spends the tries the account leaves to devices it does not know. */
async function spendAccount(email: string): Promise<void> {
  for (let attempt = 0; attempt < TRIES_PER_ACCOUNT; attempt++) {
    await signIn(email, WRONG_PASSWORD, { client: freshClient() });
  }
}

describe("[integration] auth/sign-in from a device the account knows", function () {
  this.timeout(SERIES_TIMEOUT_MS);

  let previousProxies: number | undefined;
  let user: RegisteredUser;

  const statusOf = async (password: string, deviceToken?: string) =>
    (
      await signIn(user.email, password, {
        client: freshClient(),
        deviceToken,
      })
    ).status;

  async function deviceTokenOf(account: RegisteredUser): Promise<string> {
    const answer = await signIn(account.email, account.password, {
      client: freshClient(),
    });
    return parseBody(DeviceAnswer, answer).device_token;
  }

  before(() => {
    previousProxies = getAuthConfig().trustedProxies;
    getAuthConfig().trustedProxies = 1;
  });

  after(() => {
    getAuthConfig().trustedProxies = previousProxies;
  });

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser();
  });

  it("signs in while strangers spend the account's tries (fails when one budget serves every device)", async () => {
    const deviceToken = await deviceTokenOf(user);
    await spendAccount(user.email);

    expect(await statusOf(user.password)).to.equal(HTTP_TOO_MANY_REQUESTS);
    expect(await statusOf(user.password, deviceToken)).to.equal(HTTP_OK);
  });

  it("signs in from a client address strangers spent", async () => {
    const deviceToken = await deviceTokenOf(user);
    const client = freshClient();
    spendClientTries(client, TRIES_PER_CLIENT);

    const { email, password } = user;
    expect((await signIn(email, password, { client })).status).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
    expect(
      (await signIn(email, password, { client, deviceToken })).status,
    ).to.equal(HTTP_OK);
  });

  it("limits the device's own tries (fails when a known device is not counted)", async () => {
    const deviceToken = await deviceTokenOf(user);
    for (let attempt = 0; attempt < TRIES_PER_ACCOUNT; attempt++) {
      expect(await statusOf(WRONG_PASSWORD, deviceToken)).to.equal(
        HTTP_UNAUTHORIZED,
      );
    }

    expect(await statusOf(user.password, deviceToken)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
    expect(await statusOf(user.password)).to.equal(HTTP_OK);
  });

  it("does not take the token of another account", async () => {
    const strangerToken = await deviceTokenOf(await registerUser());
    await spendAccount(user.email);

    expect(await statusOf(user.password, strangerToken)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
  });

  it("forgets the devices once the password changes", async () => {
    const deviceToken = await deviceTokenOf(user);
    const changed = await authorizedClient(user.accessToken).post(
      pageRoutePath("/settings/user/security", "/password"),
      { currentPassword: user.password, password: NEW_PASSWORD },
    );
    expect(changed.status).to.equal(HTTP_OK);
    await spendAccount(user.email);

    expect(await statusOf(NEW_PASSWORD, deviceToken)).to.equal(
      HTTP_TOO_MANY_REQUESTS,
    );
  });

  it("gives a token to no renewal of a session", async () => {
    const renewed = await createClient().post("/api/auth/refresh", {
      token: user.refreshToken,
    });
    expect(parseAuthBody(renewed)).to.not.have.property("device_token");
  });

  it("lets a new device in by a password reset (fails when the reset leaves the device unknown)", async () => {
    await spendAccount(user.email);
    await createClient().post("/api/auth/forgot-password", {
      email: user.email,
    });
    const account = await GetModel(UserModel).getByEmail(user.email);
    const reset = await createClient().post("/api/auth/reset-password", {
      email: user.email,
      token: account?.forgotPasswordToken,
      password: NEW_PASSWORD,
    });

    const { device_token: deviceToken } = parseBody(DeviceAnswer, reset);
    expect(await statusOf(NEW_PASSWORD)).to.equal(HTTP_TOO_MANY_REQUESTS);
    expect(await statusOf(NEW_PASSWORD, deviceToken)).to.equal(HTTP_OK);
  });
});
