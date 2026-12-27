import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance, AxiosResponse } from "axios";
import { expect } from "chai";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite, renderedEmails } from "../../helpers/emails";
import {
  dropPassword,
  findUserByEmail,
  updateUserByEmail,
} from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";
import { parseBody } from "../../helpers/parse-body";
import {
  allowNextEmailCode,
  lastEmailedCode,
  MethodEnabledBody,
  storedUser,
  TWO_FACTOR,
} from "../../helpers/two-factor";

const SECURITY = pageRoutePath("/settings/user/security");
const DELETION = pageRoutePath("/settings/user/profile", "/account-deletion");
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const NEW_PASSWORD = "Antelope26!";
const ENROLLED_SECRET = "enrolled-secret";
const CODE_REQUIRED = "error.proof_code_required";

let user: RegisteredUser;
let client: AxiosInstance;

async function setScene(): Promise<void> {
  renderedEmails.length = 0;
  await resetDatabase();
  await registerUser({ owner: true });
  user = await registerUser();
  client = authorizedClient(user.accessToken);
}

const post = (path: string, body: Record<string, string>) =>
  client.post(path, body);

function expectOk(answer: AxiosResponse): void {
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
}

function expectCodeRequired(answer: AxiosResponse): void {
  expect([answer.status, answer.data]).to.deep.equal([
    HTTP_BAD_REQUEST,
    CODE_REQUIRED,
  ]);
}

async function emailedCode(): Promise<string> {
  await allowNextEmailCode(user.userId);
  expectOk(await post(`${TWO_FACTOR}/request-email-code`, {}));
  return lastEmailedCode();
}

const signInWith = (password: string) =>
  createClient().post("/api/auth/login", { email: user.email, password });

const wrongFor = (code: string): string =>
  code === "000000" ? "000001" : "000000";

describe("[integration] auth/changes to an account without a password", () => {
  captureEmailsInSuite();
  beforeEach(async () => {
    await setScene();
    await dropPassword(user.userId);
  });

  it("sets a first password only with a code sent to its address", async () => {
    const setPassword = (code?: string) =>
      post(`${SECURITY}/password`, {
        password: NEW_PASSWORD,
        ...(code && { code }),
      });
    expectCodeRequired(await setPassword());
    const code = await emailedCode();
    expect((await setPassword(wrongFor(code))).status).to.equal(
      HTTP_UNAUTHORIZED,
    );
    expect((await signInWith(NEW_PASSWORD)).status).to.equal(HTTP_UNAUTHORIZED);

    expectOk(await setPassword(code));
    expectOk(await signInWith(NEW_PASSWORD));
  });

  it("enrols an authenticator only with a code sent to its address", async () => {
    expectCodeRequired(await post(`${TWO_FACTOR}/enable-totp`, {}));
    expect((await storedUser(user.userId)).twoFactorPendingSecret).to.not.be.a(
      "string",
    );
    expectOk(
      await post(`${TWO_FACTOR}/enable-totp`, { code: await emailedCode() }),
    );
  });

  it("turns email codes on with the one code of the setup", async () => {
    expectOk(await post(`${TWO_FACTOR}/enable-email`, {}));
    expectOk(
      await post(`${TWO_FACTOR}/confirm-email`, {
        code: await lastEmailedCode(),
      }),
    );
  });

  it("is deleted only with a code sent to its address", async () => {
    const remove = (code?: string) =>
      post(DELETION, { confirmation: user.email, ...(code && { code }) });
    expectCodeRequired(await remove());
    expect((await findUserByEmail(user.email))._id).to.equal(user.userId);
    expectOk(await remove(await emailedCode()));
    expect(await findUserByEmail(user.email).catch(() => undefined)).to.equal(
      undefined,
    );
  });
});

describe("[integration] auth/changes to a second factor", () => {
  captureEmailsInSuite();
  let backupCodes: string[];
  let newEmail: string;

  const withPassword = (path: string, body: Record<string, string> = {}) =>
    post(path, { currentPassword: user.password, ...body });
  const moveEmail = (body: Record<string, string> = {}) =>
    withPassword(`${SECURITY}/email`, { email: newEmail, ...body });

  beforeEach(async () => {
    await setScene();
    newEmail = `moved-${user.userId}@test.local`.toLowerCase();
    expectOk(await withPassword(`${TWO_FACTOR}/enable-email`));
    const confirmed = await post(`${TWO_FACTOR}/confirm-email`, {
      code: await lastEmailedCode(),
    });
    backupCodes = parseBody(MethodEnabledBody, confirmed).backupCodes ?? [];
  });

  it("moves the address that receives the codes only with a code", async () => {
    expectCodeRequired(await moveEmail());
    const pending = await client.get(SECURITY);
    expect(pending.data.pendingEmail).to.equal(null);
    expectOk(await moveEmail({ code: await emailedCode() }));
  });

  it("adds a method only with a code of the one it has", async () => {
    expectCodeRequired(await withPassword(`${TWO_FACTOR}/enable-totp`));
    expectOk(
      await withPassword(`${TWO_FACTOR}/enable-totp`, {
        code: await emailedCode(),
      }),
    );
  });

  it("replaces an authenticator with a code of it or a backup code, not one of another method", async () => {
    await updateUserByEmail(user.email, {
      twoFactorMethods: ["email", "totp"],
      twoFactorSecret: ENROLLED_SECRET,
    });
    const replace = (code?: string) =>
      withPassword(`${TWO_FACTOR}/enable-totp`, { ...(code && { code }) });
    expectCodeRequired(await replace());
    expect((await replace(await emailedCode())).status).to.equal(
      HTTP_UNAUTHORIZED,
    );
    expect((await storedUser(user.userId)).twoFactorPendingSecret).to.not.be.a(
      "string",
    );

    expectOk(await replace(backupCodes[0]));
    expect((await replace(backupCodes[0])).status).to.equal(HTTP_UNAUTHORIZED);
    expect((await storedUser(user.userId)).twoFactorSecret).to.equal(
      ENROLLED_SECRET,
    );
  });
});
