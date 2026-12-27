import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { generateCode } from "2fa";
import {
  generateTwoFactorToken,
  validateTwoFactorToken,
} from "../../../implementations/dms-auth";
import { assertSecondFactor } from "../../../pages/settings/users/identity-proof";
import { acceptTotpCode, totpStepAt } from "../../../utils";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import {
  captureEmailsInSuite,
  emailOutage,
  renderedEmails,
} from "../../helpers/emails";
import { updateUserByEmail } from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";
import { parseBody } from "../../helpers/parse-body";
import {
  allowNextEmailCode,
  keyOfManualKey,
  lastEmailedCode,
  lockoutNotifications,
  MethodEnabledBody,
  signIn,
  sleep,
  storedUser,
  tryWrongCodes,
  TWO_FACTOR,
  TWO_FACTOR_EMAIL_TEMPLATE,
  verify,
} from "../../helpers/two-factor";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_INTERNAL_ERROR = 500;
const ATTEMPTS_PER_CHALLENGE = 5;
const TOTP_STEP_MS = 30 * 1000;

const TOTP_SAFE_MARGIN_MS = 3 * 1000;

const TOTP_BOUNDARY_OVERSHOOT_MS = 50;
const ATTEMPTS_PER_ACCOUNT = 10;
const TEST_TIMEOUT_MS = 20 * 1000;
/** Leaves room for {@link currentTotpCode} to wait for the next step. */
const STEP_WAIT_TIMEOUT_MS = 30 * 1000;
const MINUTE_MS = 60 * 1000;
const TRY_EVERY_MINUTES = 5;
/** Ten tries fill the hour at minute 45, and the first leaves it at 60. */
const LAST_TRY_MINUTE = 85;
const NOTIFICATION_SETTLE_MS = 500;
const SHA256_HEX = /^[0-9a-f]{64}$/;

async function currentTotpCode(secret: string): Promise<string> {
  const leftInStep = TOTP_STEP_MS - (Date.now() % TOTP_STEP_MS);
  if (leftInStep < TOTP_SAFE_MARGIN_MS) {
    await sleep(leftInStep + TOTP_BOUNDARY_OVERSHOOT_MS);
  }
  return generateCode(secret, totpStepAt(Date.now()));
}

interface EnabledTotp {
  secret: string;
  code: string;
  backupCodes: string[];
}

async function enableTotp(
  client: AxiosInstance,
  user: RegisteredUser,
): Promise<EnabledTotp> {
  const setup = await client.post<{ manualKey: string }>(
    `${TWO_FACTOR}/enable-totp`,
    {
      currentPassword: user.password,
    },
  );
  expect(setup.status, JSON.stringify(setup.data)).to.equal(HTTP_OK);
  const secret = keyOfManualKey(setup.data.manualKey);
  const code = await currentTotpCode(secret);
  const confirmed = await client.post(`${TWO_FACTOR}/confirm-totp`, { code });
  expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(HTTP_OK);
  const { backupCodes } = parseBody(MethodEnabledBody, confirmed);
  if (!backupCodes) throw new Error("Confirming TOTP issued no backup codes");
  return { secret, code, backupCodes };
}

const emailedCodeCount = (): number =>
  renderedEmails.filter((email) => email.template === TWO_FACTOR_EMAIL_TEMPLATE)
    .length;

async function duringEmailOutage<T>(request: () => Promise<T>): Promise<T> {
  emailOutage.isOn = true;
  try {
    return await request();
  } finally {
    emailOutage.isOn = false;
  }
}

let user: RegisteredUser;

let client: AxiosInstance;

const methods = async () =>
  (await client.get<{ methods: string[] }>(TWO_FACTOR)).data.methods;

const startEmailSetup = () =>
  client.post(`${TWO_FACTOR}/enable-email`, {
    currentPassword: user.password,
  });

async function resetTwoFactorUser() {
  renderedEmails.length = 0;
  await resetDatabase();
  user = await registerUser({ owner: true });
  client = authorizedClient(user.accessToken);
}

describe("[integration] auth/two-factor codes", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();

  beforeEach(resetTwoFactorUser);

  describe("sign-in challenge", () => {
    it("is spent after 5 codes, even before the right one comes", async () => {
      const { backupCodes } = await enableTotp(client, user);
      const token = await signIn(user);
      await tryWrongCodes(token, ATTEMPTS_PER_CHALLENGE);

      const spent = await verify(token, "backup", backupCodes[0]);
      expect(spent.status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect(JSON.stringify(spent.data)).to.include(
        "error.too_many_2fa_attempts",
      );

      const fresh = await verify(await signIn(user), "backup", backupCodes[0]);
      expect(fresh.status, JSON.stringify(fresh.data)).to.equal(HTTP_OK);
    });

    it("gives two sign-ins in the same second a challenge each", async () => {
      const { backupCodes } = await enableTotp(client, user);
      const { tenantId } = await validateTwoFactorToken(await signIn(user));
      const stored = await storedUser(user.userId);
      const [first, second] = [
        generateTwoFactorToken(tenantId, stored),
        generateTwoFactorToken(tenantId, stored),
      ];
      expect(first.token).to.not.equal(second.token);

      await tryWrongCodes(first.token, ATTEMPTS_PER_CHALLENGE);
      const other = await verify(second.token, "backup", backupCodes[0]);
      expect(other.status, JSON.stringify(other.data)).to.equal(HTTP_OK);
    });

    it("opens one session, whatever code comes next", async () => {
      const { backupCodes } = await enableTotp(client, user);
      const token = await signIn(user);
      const first = await verify(token, "backup", backupCodes[0]);
      expect(first.status, JSON.stringify(first.data)).to.equal(HTTP_OK);

      const second = await verify(token, "backup", backupCodes[1]);
      expect(second.status).to.equal(HTTP_UNAUTHORIZED);
      expect(JSON.stringify(second.data)).to.include(
        "error.2fa_challenge_used",
      );
    });

    it("refuses every code once the account took 10 wrong ones, even after a new sign-in", async () => {
      const { backupCodes } = await enableTotp(client, user);
      const challenges = ATTEMPTS_PER_ACCOUNT / ATTEMPTS_PER_CHALLENGE;
      for (let challenge = 0; challenge < challenges; challenge++) {
        await tryWrongCodes(await signIn(user), ATTEMPTS_PER_CHALLENGE);
      }

      const locked = await verify(await signIn(user), "backup", backupCodes[0]);
      expect(locked.status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect(JSON.stringify(locked.data)).to.include(
        "error.too_many_2fa_attempts_account",
      );
      expect(await lockoutNotifications(user.userId)).to.equal(1);
    });

    it("forgets the account's wrong codes once a right one comes", async () => {
      const { backupCodes } = await enableTotp(client, user);
      await tryWrongCodes(await signIn(user), ATTEMPTS_PER_CHALLENGE);
      await tryWrongCodes(await signIn(user), ATTEMPTS_PER_CHALLENGE - 1);
      const right = await verify(await signIn(user), "backup", backupCodes[0]);
      expect(right.status, JSON.stringify(right.data)).to.equal(HTTP_OK);

      await tryWrongCodes(await signIn(user), ATTEMPTS_PER_CHALLENGE);
      const next = await verify(await signIn(user), "backup", backupCodes[1]);
      expect(next.status, JSON.stringify(next.data)).to.equal(HTTP_OK);
    });
  });
});

describe("[integration] auth/two-factor codes", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();

  beforeEach(resetTwoFactorUser);

  describe("sign-in challenge", () => {
    it("sends no more email codes for a spent challenge", async () => {
      await startEmailSetup();
      await client.post(`${TWO_FACTOR}/confirm-email`, {
        code: await lastEmailedCode(),
      });
      const token = await signIn(user);
      await tryWrongCodes(token, ATTEMPTS_PER_CHALLENGE);
      await allowNextEmailCode(user.userId);

      const response = await createClient().post(
        "/api/auth/request-2fa-email",
        { token },
      );
      expect(response.status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect(JSON.stringify(response.data)).to.include(
        "error.too_many_2fa_attempts",
      );
    });

    it("stores the emailed code hashed, and signs in with it once", async () => {
      await startEmailSetup();
      await client.post(`${TWO_FACTOR}/confirm-email`, {
        code: await lastEmailedCode(),
      });
      await allowNextEmailCode(user.userId);
      const token = await signIn(user);
      const requested = await createClient().post(
        "/api/auth/request-2fa-email",
        { token },
      );
      expect(requested.status, JSON.stringify(requested.data)).to.equal(
        HTTP_OK,
      );
      const code = await lastEmailedCode();

      const stored = (await storedUser(user.userId)).twoFactorEmailCode;
      expect(stored).to.match(SHA256_HEX);
      expect(stored).to.not.equal(code);

      expect((await verify(token, "email", code)).status).to.equal(HTTP_OK);
      expect((await verify(token, "email", code)).status).to.equal(
        HTTP_UNAUTHORIZED,
      );
    });
  });
});

describe("[integration] auth/two-factor codes", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();

  beforeEach(resetTwoFactorUser);

  describe("authenticator codes", () => {
    it("refuses a code already accepted, at sign-in and on the Security page", async () => {
      const { code } = await enableTotp(client, user);

      expect((await verify(await signIn(user), "totp", code)).status).to.equal(
        HTTP_UNAUTHORIZED,
      );
      const regenerated = await client.post(`${TWO_FACTOR}/regenerate-backup`, {
        code,
      });
      expect(regenerated.status).to.equal(HTTP_UNAUTHORIZED);
      const disabled = await client.post(`${TWO_FACTOR}/disable`, {
        method: "totp",
        code,
      });
      expect(disabled.status).to.equal(HTTP_UNAUTHORIZED);
      expect(await methods()).to.include("totp");
    });

    it("accepts a later code once, and never an earlier one", async () => {
      const { secret } = await enableTotp(client, user);
      const userModel = GetModel(UserModel);
      const later = Date.now() + 10 * TOTP_STEP_MS;
      const laterCode = generateCode(secret, totpStepAt(later));
      const earlier = Date.now() + 5 * TOTP_STEP_MS;
      const earlierCode = generateCode(secret, totpStepAt(earlier));

      const accept = async (code: string, now: number) =>
        acceptTotpCode(
          userModel,
          await storedUser(user.userId),
          secret,
          code,
          now,
        );
      expect(await accept(laterCode, later)).to.equal(true);
      expect(await accept(laterCode, later)).to.equal(false);
      expect(await accept(earlierCode, earlier)).to.equal(false);

      expect(await signIn(user)).to.be.a("string");
    });

    it("lets only one of two concurrent uses of a code through", async () => {
      const { secret } = await enableTotp(client, user);
      const userModel = GetModel(UserModel);
      const later = Date.now() + 3 * TOTP_STEP_MS;
      const code = generateCode(secret, totpStepAt(later));
      const [first, second] = await Promise.all([
        storedUser(user.userId),
        storedUser(user.userId),
      ]);

      const outcomes = await Promise.all([
        acceptTotpCode(userModel, first, secret, code, later),
        acceptTotpCode(userModel, second, secret, code, later),
      ]);
      expect(outcomes.filter(Boolean)).to.have.length(1);
    });
  });
});

describe("[integration] auth/two-factor codes", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();

  beforeEach(resetTwoFactorUser);

  describe("turning email codes on", () => {
    it("waits for the code sent to the account address", async () => {
      const started = await startEmailSetup();
      expect(started.status, JSON.stringify(started.data)).to.equal(HTTP_OK);
      expect(await methods()).to.not.include("email");
      const code = await lastEmailedCode();
      const wrong = code === "000000" ? "000001" : "000000";

      const refused = await client.post(`${TWO_FACTOR}/confirm-email`, {
        code: wrong,
      });
      expect(refused.status).to.equal(HTTP_UNAUTHORIZED);
      expect(await methods()).to.not.include("email");

      const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
        code,
      });
      expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(
        HTTP_OK,
      );
      expect(confirmed.data.backupCodes).to.have.length.greaterThan(0);
      expect(await methods()).to.include("email");
    });

    it("refuses a confirmation that no setup started", async () => {
      const response = await client.post(`${TWO_FACTOR}/confirm-email`, {
        code: "123456",
      });
      expect(response.status).to.equal(HTTP_BAD_REQUEST);
      expect(await methods()).to.not.include("email");
    });

    it("resends the code of a setup in progress, and only then", async () => {
      const unstarted = await client.post(`${TWO_FACTOR}/request-email-code`);
      expect(unstarted.status).to.equal(HTTP_BAD_REQUEST);

      await startEmailSetup();
      const first = await lastEmailedCode();
      await allowNextEmailCode(user.userId);
      const resent = await client.post(`${TWO_FACTOR}/request-email-code`);
      expect(resent.status, JSON.stringify(resent.data)).to.equal(HTTP_OK);
      const second = await lastEmailedCode();

      if (first !== second) {
        const stale = await client.post(`${TWO_FACTOR}/confirm-email`, {
          code: first,
        });
        expect(stale.status).to.equal(HTTP_UNAUTHORIZED);
      }
      const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
        code: second,
      });
      expect(confirmed.status).to.equal(HTTP_OK);
    });

    it("reopens a setup whose code is still valid, without sending another", async () => {
      await startEmailSetup();
      const code = await lastEmailedCode();

      const reopened = await startEmailSetup();
      expect(reopened.status, JSON.stringify(reopened.data)).to.equal(HTTP_OK);
      expect(emailedCodeCount()).to.equal(1);
      const resent = await client.post(`${TWO_FACTOR}/request-email-code`);
      expect(resent.status).to.equal(HTTP_TOO_MANY_REQUESTS);

      const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
        code,
      });
      expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(
        HTTP_OK,
      );
    });

    it("refuses a malformed setup body before it looks at the resend wait", async () => {
      await startEmailSetup();
      await client.post(`${TWO_FACTOR}/confirm-email`, {
        code: await lastEmailedCode(),
      });
      await allowNextEmailCode(user.userId);
      const resent = await client.post(`${TWO_FACTOR}/request-email-code`);
      expect(resent.status, JSON.stringify(resent.data)).to.equal(HTTP_OK);

      const malformed = await client.post(`${TWO_FACTOR}/enable-email`, {
        currentPassword: 5,
      });
      expect(malformed.status, JSON.stringify(malformed.data)).to.equal(
        HTTP_BAD_REQUEST,
      );
      const waiting = await startEmailSetup();
      expect(waiting.status).to.equal(HTTP_TOO_MANY_REQUESTS);
    });

    it("keeps no code and starts no wait when the email could not be sent", async () => {
      const failed = await duringEmailOutage(startEmailSetup);
      expect(failed.status).to.be.at.least(HTTP_INTERNAL_ERROR);
      const stored = await storedUser(user.userId);
      expect(stored.twoFactorEmailCode ?? null).to.equal(null);
      expect(stored.twoFactorEmailCodeRequestedAt ?? null).to.equal(null);

      const retried = await startEmailSetup();
      expect(retried.status, JSON.stringify(retried.data)).to.equal(HTTP_OK);
      const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
        code: await lastEmailedCode(),
      });
      expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(
        HTTP_OK,
      );
    });

    it("keeps the previous code and its wait when a resend could not be sent", async () => {
      await startEmailSetup();
      await allowNextEmailCode(user.userId);
      const before = await storedUser(user.userId);

      const failed = await duringEmailOutage(() =>
        client.post(`${TWO_FACTOR}/request-email-code`),
      );
      expect(failed.status).to.be.at.least(HTTP_INTERNAL_ERROR);
      const after = await storedUser(user.userId);
      expect(after.twoFactorEmailCode).to.equal(before.twoFactorEmailCode);
      expect(after.twoFactorEmailCodeRequestedAt).to.deep.equal(
        before.twoFactorEmailCodeRequestedAt,
      );

      const resent = await client.post(`${TWO_FACTOR}/request-email-code`);
      expect(resent.status, JSON.stringify(resent.data)).to.equal(HTTP_OK);
    });
  });
});

describe("[integration] auth/two-factor codes", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();

  beforeEach(resetTwoFactorUser);

  it("sends one code to requests made at once, and that code works (fails when the wait is stored after the send)", async () => {
    await startEmailSetup();
    await allowNextEmailCode(user.userId);
    renderedEmails.length = 0;

    const answers = await Promise.all(
      Array.from({ length: 5 }, () =>
        client.post(`${TWO_FACTOR}/request-email-code`),
      ),
    );

    expect(
      answers.map(({ status }) => status).sort((a, b) => a - b),
    ).to.deep.equal([
      HTTP_OK,
      ...Array.from({ length: 4 }, () => HTTP_TOO_MANY_REQUESTS),
    ]);
    expect(emailedCodeCount()).to.equal(1);
    const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
      code: await lastEmailedCode(),
    });
    expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(HTTP_OK);
  });
});

describe("[integration] auth/two-factor methods", function () {
  this.timeout(STEP_WAIT_TIMEOUT_MS);

  captureEmailsInSuite();

  beforeEach(resetTwoFactorUser);

  const forgetLastStep = () =>
    updateUserByEmail(user.email, { twoFactorTotpLastStep: null });

  it("leaves no method after both are turned off at once (fails when each writes the list it read)", async () => {
    const { secret } = await enableTotp(client, user);
    const code = await currentTotpCode(secret);
    await forgetLastStep();
    const started = await client.post(`${TWO_FACTOR}/enable-email`, {
      currentPassword: user.password,
      code,
    });
    expect(started.status, JSON.stringify(started.data)).to.equal(HTTP_OK);
    await client.post(`${TWO_FACTOR}/confirm-email`, {
      code: await lastEmailedCode(),
    });
    await allowNextEmailCode(user.userId);
    await client.post(`${TWO_FACTOR}/request-email-code`);
    const emailed = await lastEmailedCode();
    await forgetLastStep();
    const generated = await currentTotpCode(secret);

    const answers = await Promise.all([
      client.post(`${TWO_FACTOR}/disable`, { method: "totp", code: generated }),
      client.post(`${TWO_FACTOR}/disable`, { method: "email", code: emailed }),
    ]);

    for (const { status, data } of answers)
      expect(status, JSON.stringify(data)).to.equal(HTTP_OK);
    const stored = await storedUser(user.userId);
    expect(stored.twoFactorMethods).to.deep.equal([]);
    expect(stored.twoFactorBackupCodes).to.deep.equal([]);
  });

  it("accepts the code of a new app in the step the old app's code was used (fails when the new secret is held to the old one's step)", async () => {
    const { secret } = await enableTotp(client, user);
    await forgetLastStep();
    const setup = await client.post<{ manualKey: string }>(
      `${TWO_FACTOR}/enable-totp`,
      {
        currentPassword: user.password,
        code: await currentTotpCode(secret),
      },
    );
    expect(setup.status, JSON.stringify(setup.data)).to.equal(HTTP_OK);

    const code = await currentTotpCode(keyOfManualKey(setup.data.manualKey));
    const confirmed = await client.post(`${TWO_FACTOR}/confirm-totp`, { code });

    expect(confirmed.status, JSON.stringify(confirmed.data)).to.equal(HTTP_OK);
    const reused = await client.post(`${TWO_FACTOR}/disable`, {
      method: "totp",
      code,
    });
    expect(reused.status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("warns once in an hour that codes are refused (fails when the warning follows the oldest try of a moving window)", async () => {
    const stored = await storedUser(user.userId);
    const start = Date.now();
    for (let minute = 0; minute <= LAST_TRY_MINUTE; minute += TRY_EVERY_MINUTES)
      await assertSecondFactor(
        stored,
        async () => false,
        new Date(start + minute * MINUTE_MS),
      ).catch(() => undefined);

    expect(await lockoutNotifications(user.userId)).to.equal(1);
    await sleep(NOTIFICATION_SETTLE_MS);
    expect(await lockoutNotifications(user.userId)).to.equal(1);
  });
});
