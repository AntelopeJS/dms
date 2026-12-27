import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { assert, expect } from "chai";
import { SignInAttemptsModel } from "../../../db/models";
import { type RegisteredUser, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import {
  captureEmailsInSuite,
  lastRenderedEmail,
  renderedEmails,
} from "../../helpers/emails";
import { createClient } from "../../helpers/http";

const RESET_EMAIL = "EmailResetPassword";
const WRONG_CODE = "AAAAAAAAAA";
const WRONG_TRIES = 30;
const PARALLEL_REQUESTS = 12;
const NEW_PASSWORD = "Recovered26!";
const HTTP_BAD_REQUEST = 400;
const HTTP_MULTIPLE_CHOICES = 300;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const QUICK_EMAILS = 5;
const MAIL_SETTLE_MS = 100;
/** 10 characters out of 32: about 10^15 codes. */
const STRONG_CODE = /^[A-HJ-NP-Z2-9]{10}$/;

const post = (route: string, body: Record<string, string>) =>
  createClient().post(`/api/auth/${route}`, body);

describe("[integration] auth/reset code, whoever else asks or guesses", () => {
  captureEmailsInSuite();

  let user: RegisteredUser;

  const ask = () => post("forgot-password", { email: user.email });
  const validate = (token: string) =>
    post("validate-forgot-password-token", { email: user.email, token });

  async function storedCode(): Promise<string> {
    const account = await GetModel(UserModel).getByEmail(user.email);
    const code = account?.forgotPasswordToken;
    assert.isString(code);
    assert.exists(code);
    return code;
  }

  async function askCode(): Promise<string> {
    await ask();
    return storedCode();
  }

  async function letTimePass(ms: number): Promise<void> {
    const attempts = GetModel(SignInAttemptsModel);
    for (const row of await attempts.getAll()) {
      await attempts.update(row._id, {
        createdAt: new Date(row.createdAt.getTime() - ms),
      });
    }
    const users = GetModel(UserModel);
    const requestedAt = (await users.getByEmail(user.email))
      ?.forgotPasswordRequestedAt;
    if (!requestedAt) return;
    await users.update(user.userId, {
      forgotPasswordRequestedAt: new Date(requestedAt.getTime() - ms),
    });
  }

  async function sentCount(): Promise<number> {
    await new Promise((resolve) => setTimeout(resolve, MAIL_SETTLE_MS));
    return renderedEmails.filter(({ template }) => template === RESET_EMAIL)
      .length;
  }

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser();
    renderedEmails.length = 0;
  });

  it("still takes the right code after many wrong ones (fails when wrong tries withdraw it)", async () => {
    const code = await askCode();
    const wrong = await Promise.all(
      Array.from({ length: WRONG_TRIES }, () => validate(WRONG_CODE)),
    );
    expect(new Set(wrong.map(({ status }) => status))).to.deep.equal(
      new Set([HTTP_BAD_REQUEST]),
    );

    expect((await validate(code)).status).to.be.below(HTTP_MULTIPLE_CHOICES);
  });

  it("sends a code too long to guess (fails with 6 characters)", async () => {
    expect(await askCode()).to.match(STRONG_CODE);
  });

  it("refuses a stored code short enough to guess", async () => {
    await GetModel(UserModel).update(user.userId, {
      forgotPasswordToken: "ABC123",
      forgotPasswordRequestedAt: new Date(),
    });
    expect((await validate("ABC123")).status).to.equal(HTTP_BAD_REQUEST);
    expect(await askCode()).to.match(STRONG_CODE);
  });

  it("sends the same code again (fails when a stranger's request replaces the owner's code)", async () => {
    const code = await askCode();
    await letTimePass(2 * MINUTE_MS);

    expect(await askCode()).to.equal(code);
    expect(await sentCount()).to.equal(2);
    const mail = await lastRenderedEmail(RESET_EMAIL);
    expect(mail?.props).to.include({ resetCode: code });
  });

  it("sends another code once half of its lifetime is gone", async () => {
    const code = await askCode();
    await letTimePass(13 * HOUR_MS);

    const next = await askCode();
    expect(next).to.not.equal(code);
    expect((await validate(next)).status).to.be.below(HTTP_MULTIPLE_CHOICES);
  });

  it("sends one email for requests made at once (fails when the wait is read and written apart)", async () => {
    await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, ask));
    expect(await sentCount()).to.equal(1);
  });

  it("waits an hour between emails after the first ones, and the code keeps working", async () => {
    const code = await askCode();
    for (let sent = 1; sent < QUICK_EMAILS + 2; sent++) {
      await letTimePass(2 * MINUTE_MS);
      await ask();
    }
    expect(await sentCount()).to.equal(QUICK_EMAILS);
    expect((await validate(code)).status).to.be.below(HTTP_MULTIPLE_CHOICES);

    await letTimePass(HOUR_MS);
    await ask();
    expect(await sentCount()).to.equal(QUICK_EMAILS + 1);
  });

  it("sends a new code once the last one was used (fails when the hour's wait outlives the code)", async () => {
    const code = await askCode();
    for (let sent = 1; sent < QUICK_EMAILS; sent++) {
      await letTimePass(2 * MINUTE_MS);
      await ask();
    }
    const reset = await post("reset-password", {
      email: user.email,
      token: code,
      password: NEW_PASSWORD,
    });
    expect(reset.status).to.be.below(HTTP_MULTIPLE_CHOICES);
    await letTimePass(2 * MINUTE_MS);

    expect(await askCode()).to.match(STRONG_CODE);
    expect(await sentCount()).to.equal(QUICK_EMAILS + 1);
  });

  it("takes the code typed with spaces, dashes and small letters", async () => {
    const code = await askCode();
    const typed = ` ${code.slice(0, 5)}-${code.slice(5)} `.toLowerCase();
    expect((await validate(typed)).status).to.be.below(HTTP_MULTIPLE_CHOICES);
  });
});
