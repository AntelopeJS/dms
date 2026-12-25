import { GetModel } from "@antelopejs/interface-database-decorators";
import { SessionModel, UserModel } from "@antelopejs/interface-dms/auth/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { assert, expect } from "chai";
import {
  authorizedClient,
  loginUser,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { UserEmailChangesModel } from "../../../db/models";
import { hashCode } from "../../../utils";
import { resetDatabase } from "../../helpers/db";
import { createClient } from "../../helpers/http";

const NEW_PASSWORD = "Recovered26!";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_MULTIPLE_CHOICES = 300;

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

async function requestCode(email: string): Promise<string> {
  const response = await createClient().post("/api/auth/forgot-password", {
    email,
  });
  expect(response.status).to.be.below(HTTP_MULTIPLE_CHOICES);
  const user = await GetModel(UserModel).getByEmail(email);
  const token = user?.forgotPasswordToken;
  assert.isString(token);
  assert.exists(token);
  return token;
}

function validateCode(email: string, token: string) {
  return createClient().post("/api/auth/validate-forgot-password-token", {
    email,
    token,
  });
}

function resetPassword(email: string, token: string) {
  return createClient().post("/api/auth/reset-password", {
    email,
    token,
    password: NEW_PASSWORD,
  });
}

async function meStatus(accessToken: string): Promise<number> {
  return (await authorizedClient(accessToken).get("/api/auth/me")).status;
}

async function refreshStatus(refreshToken: string): Promise<number> {
  const response = await createClient().post("/api/auth/refresh", {
    token: refreshToken,
  });
  return response.status;
}

async function expectSignedOut(device: TokenPair): Promise<void> {
  expect(await meStatus(device.accessToken)).to.equal(HTTP_UNAUTHORIZED);
  expect(await refreshStatus(device.refreshToken)).to.equal(HTTP_UNAUTHORIZED);
}

describe("[integration] auth/password reset under way when the account changes", () => {
  const MOVED_EMAIL = "moved@test.local";
  const EMAIL_CODE = "246810";
  let user: RegisteredUser;

  const security = (route: string, body: Record<string, string>) =>
    authorizedClient(user.accessToken).post(
      pageRoutePath("/settings/user/security", route),
      body,
    );

  async function moveEmail(): Promise<void> {
    await GetModel(UserEmailChangesModel).replacePending({
      userId: user.userId,
      email: MOVED_EMAIL,
      codeHash: hashCode(user.userId, EMAIL_CODE),
      requestedAt: new Date(),
    });
    const moved = await security("/email/confirm", { code: EMAIL_CODE });
    expect(moved.status, JSON.stringify(moved.data)).to.equal(HTTP_OK);
  }

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser();
  });

  it("refuses a code sent to the previous address", async () => {
    const code = await requestCode(user.email);
    await moveEmail();

    expect((await resetPassword(MOVED_EMAIL, code)).status).to.equal(
      HTTP_BAD_REQUEST,
    );
    expect(await loginUser(MOVED_EMAIL, user.password)).to.have.property(
      "accessToken",
    );
  });

  it("sends a code to the new address right away", async () => {
    await requestCode(user.email);
    await moveEmail();

    const code = await requestCode(MOVED_EMAIL);
    expect((await resetPassword(MOVED_EMAIL, code)).status).to.be.below(
      HTTP_MULTIPLE_CHOICES,
    );
  });

  it("refuses a code asked for before the password was changed", async () => {
    const code = await requestCode(user.email);
    const changed = await security("/password", {
      currentPassword: user.password,
      password: "Changed26!",
    });
    expect(changed.status, JSON.stringify(changed.data)).to.equal(HTTP_OK);

    expect((await resetPassword(user.email, code)).status).to.equal(
      HTTP_BAD_REQUEST,
    );
  });
});

describe("[integration] auth/password reset", () => {
  let user: RegisteredUser;

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser();
  });

  it("signs out every session once the password is reset", async () => {
    const otherDevice = await loginUser(user.email, user.password);
    const code = await requestCode(user.email);

    const response = await resetPassword(user.email, code);
    expect(response.status, JSON.stringify(response.data)).to.be.below(
      HTTP_MULTIPLE_CHOICES,
    );

    await expectSignedOut(user);
    await expectSignedOut(otherDevice);
    expect(
      await GetModel(SessionModel).getByUserId(user.userId),
    ).to.have.length(0);
    const signedIn = await loginUser(user.email, NEW_PASSWORD);
    expect(await meStatus(signedIn.accessToken)).to.be.below(
      HTTP_MULTIPLE_CHOICES,
    );
  });

  it("accepts the code typed in lowercase", async () => {
    const code = (await requestCode(user.email)).toLowerCase();

    const validated = await validateCode(user.email, code);
    expect(validated.status, JSON.stringify(validated.data)).to.be.below(
      HTTP_MULTIPLE_CHOICES,
    );
    const reset = await resetPassword(user.email, code);
    expect(reset.status, JSON.stringify(reset.data)).to.be.below(
      HTTP_MULTIPLE_CHOICES,
    );
  });
});
