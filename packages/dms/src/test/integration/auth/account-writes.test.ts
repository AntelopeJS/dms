import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import { generateCode as generateTotpCode } from "2fa";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { applyConfig, getAuthConfig } from "../../../config";
import { UserEmailChangesModel } from "../../../db/models";
import {
  hashCode,
  requestEmailVerification,
  sendNewEmailCode,
  totpStepAt,
} from "../../../utils";
import {
  beforeAccountWrite,
  beforeCodeCheck,
  expectKept,
  raced,
  writeMeanwhile,
} from "../../helpers/account-races";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite, renderedEmails } from "../../helpers/emails";
import { createClient } from "../../helpers/http";
import { parseBody } from "../../helpers/parse-body";
import {
  allowNextEmailCode,
  lastEmailedCode,
  MethodEnabledBody,
  signIn,
  storedUser,
  TWO_FACTOR,
  verify,
} from "../../helpers/two-factor";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const TEST_TIMEOUT_MS = 20 * 1000;
const PROFILE = pageRoutePath("/settings/user/profile");
const REGION = pageRoutePath("/settings/user/region");
const SECURITY = pageRoutePath("/settings/user/security");
const MEMBERS = pageRoutePath("/settings/workspace/members");
const EMAIL_CHANGE_CODE = "246810";
const NEXT_PASSWORD = "NextPassw0rd26!";
const BACKUP_CODE_COUNT = 10;

const initialAuth = getAuthConfig();
let user: RegisteredUser;
let client: AxiosInstance;

/** Signs a new platform owner in before each test, on an instance that validates emails. */
function useScene(suite: Mocha.Suite): void {
  suite.timeout(TEST_TIMEOUT_MS);
  captureEmailsInSuite();
  before(() =>
    applyConfig({ auth: { ...initialAuth, mustValidateEmail: true } }),
  );
  after(() => applyConfig({ auth: initialAuth }));
  beforeEach(async () => {
    renderedEmails.length = 0;
    await resetDatabase();
    user = await registerUser({ owner: true });
    await GetModel(UserModel).update(user.userId, { lastActiveAt: new Date() });
    client = authorizedClient(user.accessToken);
  });
}

async function enableEmailMethod(): Promise<string[]> {
  await client.post(`${TWO_FACTOR}/enable-email`, {
    currentPassword: user.password,
  });
  const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
    code: await lastEmailedCode(),
  });
  return parseBody(MethodEnabledBody, confirmed).backupCodes ?? [];
}

async function newEmailedCode(): Promise<string> {
  await allowNextEmailCode(user.userId);
  await client.post(`${TWO_FACTOR}/request-email-code`);
  return lastEmailedCode();
}

describe("[integration] auth/account writes keep what another request wrote meanwhile, on the account's own pages", function () {
  useScene(this);

  it("the profile", async () => {
    const stored = await raced(user.userId, () =>
      client.post(PROFILE, { name: "New name" }),
    );
    expect(stored.name).to.equal("New name");
    expectKept(stored, ["authKey", "twoFactorTotpLastStep"]);
  });

  it("the regional preferences", async () => {
    const stored = await raced(user.userId, () =>
      client.post(`${REGION}/preferences`, { timeFormat: "h12" }),
    );
    expect(stored.timeFormat).to.equal("h12");
    expectKept(stored);
  });

  it("the email change", async () => {
    await GetModel(UserEmailChangesModel).replacePending({
      userId: user.userId,
      email: "moved@test.local",
      codeHash: hashCode(user.userId, EMAIL_CHANGE_CODE),
      requestedAt: new Date(),
    });
    const stored = await raced(user.userId, () =>
      client.post(`${SECURITY}/email/confirm`, { code: EMAIL_CHANGE_CODE }),
    );
    expect(stored.email).to.equal("moved@test.local");
    expectKept(stored);
  });

  it("the password change", async () => {
    const stored = await raced(user.userId, () =>
      client.post(`${SECURITY}/password`, {
        currentPassword: user.password,
        password: NEXT_PASSWORD,
      }),
    );
    expect(await stored.testHashAsync("password", NEXT_PASSWORD)).to.equal(
      true,
    );
    expectKept(stored, ["name", "twoFactorTotpLastStep"]);
  });

  it("signing out the other sessions, the password included", async () => {
    await beforeAccountWrite(
      async () => {
        await GetModel(UserModel).update(user.userId, {
          password: NEXT_PASSWORD,
        });
      },
      async () => {
        const answer = await client.delete(`${SECURITY}/other-sessions`);
        expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
      },
    );
    const stored = await storedUser(user.userId);
    expect(await stored.testHashAsync("password", NEXT_PASSWORD)).to.equal(
      true,
    );
  });
});

describe("[integration] auth/account writes keep what another request wrote meanwhile, on the two-factor methods", function () {
  useScene(this);

  it("the authenticator setup", async () => {
    const started = await raced(user.userId, () =>
      client.post(`${TWO_FACTOR}/enable-totp`, {
        currentPassword: user.password,
      }),
    );
    expectKept(started);
  });

  it("the authenticator setup once confirmed", async () => {
    await client.post(`${TWO_FACTOR}/enable-totp`, {
      currentPassword: user.password,
    });
    const { twoFactorPendingSecret: secret } = await storedUser(user.userId);
    if (!secret) throw new Error("No secret was stored");
    const stored = await raced(user.userId, () =>
      client.post(`${TWO_FACTOR}/confirm-totp`, {
        code: generateTotpCode(secret, totpStepAt(Date.now())),
      }),
    );
    expect(stored.twoFactorSecret).to.equal(secret);
    expect(stored.twoFactorPendingSecret).to.equal(null);
    expectKept(stored, ["name", "authKey"]);
  });

  it("the email method", async () => {
    await client.post(`${TWO_FACTOR}/enable-email`, {
      currentPassword: user.password,
    });
    const code = await lastEmailedCode();
    const stored = await raced(user.userId, () =>
      client.post(`${TWO_FACTOR}/confirm-email`, { code }),
    );
    expect(stored.twoFactorMethods).to.deep.equal(["email"]);
    expectKept(stored);
  });

  it("a new emailed code", async () => {
    await enableEmailMethod();
    await allowNextEmailCode(user.userId);
    const read = await storedUser(user.userId);
    await writeMeanwhile(user.userId);

    await sendNewEmailCode(GetModel(UserModel), read);

    const stored = await storedUser(user.userId);
    expect(stored.twoFactorEmailCode).to.be.a("string");
    expectKept(stored);
  });

  it("new backup codes", async () => {
    await enableEmailMethod();
    const code = await newEmailedCode();
    const regenerated = await raced(user.userId, () =>
      client.post(`${TWO_FACTOR}/regenerate-backup`, { code }),
    );
    expectKept(regenerated);
    expect(regenerated.twoFactorEmailCode).to.equal(null);
  });

  it("backup codes marked as saved", async () => {
    await enableEmailMethod();
    expectKept(
      await raced(user.userId, () =>
        client.post(`${TWO_FACTOR}/backup-codes-saved`),
      ),
    );
  });

  it("a method turned off", async () => {
    await enableEmailMethod();
    const code = await newEmailedCode();
    const stored = await raced(user.userId, () =>
      client.post(`${TWO_FACTOR}/disable`, { method: "email", code }),
    );
    expect(stored.twoFactorMethods).to.deep.equal([]);
    expect(stored.twoFactorBackupCodes).to.deep.equal([]);
    expectKept(stored);
  });
});

describe("[integration] auth/account writes keep what another request wrote meanwhile, on the routes used signed out, and by an administrator", function () {
  useScene(this);

  it("a reset code request", async () => {
    expectKept(
      await raced(user.userId, () =>
        createClient().post("/api/auth/forgot-password", {
          email: user.email,
        }),
      ),
    );
  });

  it("the password reset", async () => {
    await createClient().post("/api/auth/forgot-password", {
      email: user.email,
    });
    const { forgotPasswordToken: token } = await storedUser(user.userId);
    const stored = await raced(user.userId, () =>
      createClient().post("/api/auth/reset-password", {
        email: user.email,
        token,
        password: NEXT_PASSWORD,
      }),
    );
    expect(stored.forgotPasswordToken).to.equal(null);
    expect(await stored.testHashAsync("password", NEXT_PASSWORD)).to.equal(
      true,
    );
    expectKept(stored, ["name", "twoFactorTotpLastStep"]);
  });

  it("a new email validation code", async () => {
    await GetModel(UserModel).update(user.userId, {
      isValidated: false,
      validationToken: "ABC123",
      validationRequestedAt: new Date(0),
    });
    const read = await storedUser(user.userId);
    await writeMeanwhile(user.userId);

    await requestEmailVerification(GetModel(UserModel), read);

    const stored = await storedUser(user.userId);
    expect(stored.validationToken).to.not.equal("ABC123");
    expectKept(stored);
  });

  it("the email validation by its code", async () => {
    await GetModel(UserModel).update(user.userId, {
      isValidated: false,
      validationToken: "ABC123",
      validationRequestedAt: new Date(),
    });
    const stored = await raced(user.userId, () =>
      client.post("/api/auth/verify-email", { token: "ABC123" }),
    );
    expect(stored.isValidated).to.equal(true);
    expectKept(stored);
  });

  it("the email validation by a platform owner", async () => {
    const member = await registerUser();
    const stored = await raced(member.userId, () =>
      client.post(
        `${MEMBERS}/${DEFAULT_TENANT_ID}:${member.userId}/validate-email`,
      ),
    );
    expectKept(stored);
  });

  it("the platform ownership", async () => {
    const member = await registerUser();
    await beforeAccountWrite(
      () => writeMeanwhile(member.userId),
      () =>
        applyTenantOwnership(
          GetModel(UserModel),
          member.userId,
          DEFAULT_TENANT_ID,
          { roleIds: [], isTenantOwner: true },
        ),
    );
    const stored = await storedUser(member.userId);
    expect(stored.owner).to.equal(true);
    expectKept(stored);
  });
});

/** Answers a sign-in's challenge, the account written to after it was read. */
async function racedVerify(method: string, code: string): Promise<User> {
  const token = await signIn(user);
  await beforeCodeCheck(
    () => writeMeanwhile(user.userId),
    () => verify(token, method, code),
  );
  return storedUser(user.userId);
}

describe("[integration] auth/account writes keep what another request wrote meanwhile, at the second step of a sign-in", function () {
  useScene(this);

  it("a backup code", async () => {
    const [code = ""] = await enableEmailMethod();
    const stored = await racedVerify("backup", code);
    expect(stored.twoFactorBackupCodes).to.have.length(BACKUP_CODE_COUNT - 1);
    expectKept(stored);
  });

  it("an emailed code", async () => {
    await enableEmailMethod();
    const stored = await racedVerify("email", await newEmailedCode());
    expect(stored.twoFactorEmailCode).to.equal(null);
    expectKept(stored);
  });

  it("refuses a backup code replaced while it was being checked", async () => {
    const [code = ""] = await enableEmailMethod();
    const token = await signIn(user);
    const replaced = ["hash-of-a-new-code"];
    const answer = await beforeCodeCheck(
      async () => {
        await GetModel(UserModel).update(user.userId, {
          twoFactorBackupCodes: replaced,
        });
      },
      () => verify(token, "backup", code),
    );
    expect(answer.status, JSON.stringify(answer.data)).to.equal(
      HTTP_UNAUTHORIZED,
    );
    expect((await storedUser(user.userId)).twoFactorBackupCodes).to.deep.equal(
      replaced,
    );
  });

  it("lets one of two sign-ins giving the same backup code at once through", async () => {
    const [code = ""] = await enableEmailMethod();
    const tokens = [await signIn(user), await signIn(user)];
    const answers = await Promise.all(
      tokens.map((token) => verify(token, "backup", code)),
    );
    expect(answers.map(({ status }) => status)).to.have.members([
      HTTP_OK,
      HTTP_UNAUTHORIZED,
    ]);
  });
});
