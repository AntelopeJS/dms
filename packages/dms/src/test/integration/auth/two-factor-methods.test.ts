import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { assertSecondFactor } from "../../../pages/account";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite } from "../../helpers/emails";
import { updateUserByEmail } from "../../helpers/fixtures";
import {
  allowNextEmailCode,
  currentTotpCode,
  enableTotp,
  keyOfManualKey,
  lastEmailedCode,
  lockoutNotifications,
  sleep,
  storedUser,
  TWO_FACTOR,
} from "../../helpers/two-factor";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
/** Leaves room for {@link currentTotpCode} to wait for the next step. */
const STEP_WAIT_TIMEOUT_MS = 30 * 1000;
const MINUTE_MS = 60 * 1000;
const TRY_EVERY_MINUTES = 5;
/** Ten tries fill the hour at minute 45, and the first leaves it at 60. */
const LAST_TRY_MINUTE = 85;
const NOTIFICATION_SETTLE_MS = 500;

describe("[integration] auth/two-factor methods", function () {
  this.timeout(STEP_WAIT_TIMEOUT_MS);

  captureEmailsInSuite();

  let user: RegisteredUser;
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser({ owner: true });
    client = authorizedClient(user.accessToken);
  });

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
