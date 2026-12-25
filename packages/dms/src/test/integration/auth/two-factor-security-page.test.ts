import type { AxiosInstance, AxiosResponse } from "axios";
import { expect } from "chai";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite, renderedEmails } from "../../helpers/emails";
import { parseBody } from "../../helpers/parse-body";
import {
  allowNextEmailCode,
  lastEmailedCode,
  lockoutNotifications,
  MethodEnabledBody,
  signIn,
  tryWrongCodes,
  TWO_FACTOR,
  verify,
} from "../../helpers/two-factor";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const ATTEMPTS_PER_CHALLENGE = 5;
const ATTEMPTS_PER_ACCOUNT = 10;
const TEST_TIMEOUT_MS = 20 * 1000;

describe("[integration] auth/two-factor codes given on the Security page", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();

  let user: RegisteredUser;
  let client: AxiosInstance;
  let code: string;
  let wrongCode: string;
  let backupCodes: string[];

  const disable = (tried: string): Promise<AxiosResponse> =>
    client.post(`${TWO_FACTOR}/disable`, { method: "email", code: tried });
  const regenerate = (tried: string): Promise<AxiosResponse> =>
    client.post(`${TWO_FACTOR}/regenerate-backup`, { code: tried });
  const tryWrongOnPage = async (
    check: typeof disable,
    count: number,
  ): Promise<void> => {
    for (let attempt = 0; attempt < count; attempt++) {
      const refused = await check(wrongCode);
      expect(refused.status, JSON.stringify(refused.data)).to.equal(
        HTTP_UNAUTHORIZED,
      );
    }
  };
  const emailNewCode = async (): Promise<void> => {
    await allowNextEmailCode(user.userId);
    const sent = await client.post(`${TWO_FACTOR}/request-email-code`);
    expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
    code = await lastEmailedCode();
    wrongCode = code === "000000" ? "000001" : "000000";
  };

  beforeEach(async () => {
    renderedEmails.length = 0;
    await resetDatabase();
    user = await registerUser({ owner: true });
    client = authorizedClient(user.accessToken);
    await client.post(`${TWO_FACTOR}/enable-email`, {
      currentPassword: user.password,
    });
    const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
      code: await lastEmailedCode(),
    });
    backupCodes = parseBody(MethodEnabledBody, confirmed).backupCodes ?? [];
    await emailNewCode();
  });

  for (const [action, check] of [
    ["turn a method off", disable],
    ["replace the backup codes", regenerate],
  ] as const) {
    it(`refuses every code to ${action} once the account took 10 wrong ones`, async () => {
      await tryWrongOnPage(check, ATTEMPTS_PER_ACCOUNT);

      const locked = await check(code);
      expect(locked.status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect(locked.data).to.equal("error.too_many_2fa_attempts_account");
      const status = await client.get<{ methods: string[] }>(TWO_FACTOR);
      expect(status.data.methods).to.include("email");
      expect(await lockoutNotifications(user.userId)).to.equal(1);
    });

    it(`takes the right code to ${action} on the 10th try`, async () => {
      await tryWrongOnPage(check, ATTEMPTS_PER_ACCOUNT - 1);
      const accepted = await check(code);
      expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);
    });
  }

  it("counts them with the codes given at sign-in", async () => {
    await tryWrongCodes(await signIn(user), ATTEMPTS_PER_CHALLENGE);
    await tryWrongOnPage(
      regenerate,
      ATTEMPTS_PER_ACCOUNT - ATTEMPTS_PER_CHALLENGE,
    );
    expect((await disable(code)).status).to.equal(HTTP_TOO_MANY_REQUESTS);
    const locked = await verify(await signIn(user), "backup", backupCodes[0]);
    expect(locked.status).to.equal(HTTP_TOO_MANY_REQUESTS);
  });

  it("forgets the wrong codes once a right one comes", async () => {
    await tryWrongOnPage(regenerate, ATTEMPTS_PER_ACCOUNT - 1);
    expect((await regenerate(code)).status).to.equal(HTTP_OK);
    await emailNewCode();
    await tryWrongOnPage(regenerate, ATTEMPTS_PER_ACCOUNT - 1);
    expect((await regenerate(code)).status).to.equal(HTTP_OK);
  });
});

describe("[integration] auth/two-factor codes that confirm the email method", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();

  it("refuses every code once the account took 10 wrong ones", async () => {
    await resetDatabase();
    const user = await registerUser({ owner: true });
    const client = authorizedClient(user.accessToken);
    await client.post(`${TWO_FACTOR}/enable-email`, {
      currentPassword: user.password,
    });
    const code = await lastEmailedCode();
    const wrongCode = code === "000000" ? "000001" : "000000";
    const confirm = (tried: string) =>
      client.post(`${TWO_FACTOR}/confirm-email`, { code: tried });
    for (let attempt = 0; attempt < ATTEMPTS_PER_ACCOUNT; attempt++) {
      expect((await confirm(wrongCode)).status).to.equal(HTTP_UNAUTHORIZED);
    }

    expect((await confirm(code)).status).to.equal(HTTP_TOO_MANY_REQUESTS);
  });
});
