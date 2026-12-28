import { IsHTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { assert, expect } from "chai";
import { applyConfig, getAuthConfig } from "../../../config";
import { SignInAttemptsModel } from "../../../db/models";
import { requestEmailVerification } from "../../../utils";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import {
  captureEmailsInSuite,
  emailOutage,
  sentEmails,
} from "../../helpers/emails";

const ROUTE = "/api/auth/request-email-verification";
const VERIFY_ROUTE = "/api/auth/verify-email";
const HTTP_OK = 200;
const HTTP_MULTIPLE_CHOICES = 300;
const MINUTE_MS = 60 * 1000;
const HTTP_BAD_REQUEST = 400;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_INTERNAL_ERROR = 500;
const TRIES_PER_WINDOW = 10;
const WINDOW_MS = 15 * 60 * 1000;
const TOO_MANY_TRIES = "error.too_many_email_validation_attempts";
const WRONG_CODE = "------";

async function storedUser(userId: string) {
  const user = await GetModel(UserModel).get(userId);
  assert.exists(user);
  return user;
}

async function ageCode(userId: string, byMs: number): Promise<string> {
  const stored = await storedUser(userId);
  const code = stored.validationToken;
  assert.exists(code);
  stored.validationRequestedAt = new Date(Date.now() - byMs);
  await GetModel(UserModel).update(stored);
  return code;
}

function failedMailCases(account: () => RegisteredUser): void {
  describe("when the mail fails", () => {
    const requestDuringOutage = async () => {
      emailOutage.isOn = true;
      try {
        return await authorizedClient(account().accessToken).post(ROUTE);
      } finally {
        emailOutage.isOn = false;
      }
    };

    it("mails a code to the page that opens next, with no wait", async () => {
      const failed = await requestDuringOutage();
      expect(failed.status).to.equal(HTTP_INTERNAL_ERROR);

      const reopened = await authorizedClient(account().accessToken).post(
        ROUTE,
        {
          keep_live_code: true,
        },
      );

      expect(reopened.status, JSON.stringify(reopened.data)).to.equal(HTTP_OK);
      expect(sentEmails).to.have.length(1);
    });

    it("keeps the code mailed before", async () => {
      await authorizedClient(account().accessToken).post(ROUTE);
      const mailed = await ageCode(account().userId, 2 * MINUTE_MS);

      const failed = await requestDuringOutage();

      expect(failed.status).to.equal(HTTP_INTERNAL_ERROR);
      const { validationToken } = await storedUser(account().userId);
      expect(validationToken).to.equal(mailed);
    });
  });
}

function sentAtOnceCases(account: () => RegisteredUser): void {
  it("mails one code to two requests that read the account at once (fails when the last request is compared as it was read)", async () => {
    const { userId } = account();
    const readings = [await storedUser(userId), await storedUser(userId)];

    const outcomes = await Promise.allSettled(
      readings.map((user) =>
        requestEmailVerification(GetModel(UserModel), user),
      ),
    );

    expect(sentEmails).to.have.length(1);
    const refusals = outcomes.flatMap((outcome) =>
      outcome.status === "rejected" && IsHTTPResult(outcome.reason)
        ? [String(outcome.reason.getBody())]
        : [],
    );
    expect(refusals).to.deep.equal(["error.email_already_requested"]);
  });
}

describe("[integration] auth/email verification request", () => {
  const initialAuth = getAuthConfig();
  let user: RegisteredUser;

  captureEmailsInSuite();
  before(() =>
    applyConfig({ auth: { ...initialAuth, mustValidateEmail: true } }),
  );
  after(() => applyConfig({ auth: initialAuth }));

  beforeEach(async () => {
    await resetDatabase();
    user = await registerUser();
    const stored = await storedUser(user.userId);
    stored.isValidated = false;
    stored.validationToken = null;
    stored.validationRequestedAt = null;
    await GetModel(UserModel).update(stored);
    sentEmails.length = 0;
  });

  it("issues no code and sends no mail on a GET, which a page's load could send with the user's session", async () => {
    await authorizedClient(user.accessToken).get(ROUTE);
    const stored = await storedUser(user.userId);
    expect(stored.validationRequestedAt ?? null).to.equal(null);
    expect(sentEmails).to.have.length(0);
  });

  it("issues a code and mails it on a POST", async () => {
    const response = await authorizedClient(user.accessToken).post(ROUTE);
    expect(response.status).to.be.below(HTTP_MULTIPLE_CHOICES);
    const stored = await storedUser(user.userId);
    assert.instanceOf(stored.validationRequestedAt, Date);
    assert.isString(stored.validationToken);
    expect(sentEmails).to.have.length(1);
  });

  it("keeps the code already mailed while it still validates, for the page that asks as it opens", async () => {
    const client = authorizedClient(user.accessToken);
    await client.post(ROUTE, { keep_live_code: true });
    const first = await ageCode(user.userId, 2 * MINUTE_MS);
    expect(sentEmails).to.have.length(1);

    const reopened = await client.post(ROUTE, { keep_live_code: true });

    expect(reopened.status).to.be.below(HTTP_MULTIPLE_CHOICES);
    expect((await storedUser(user.userId)).validationToken).to.equal(first);
    expect(sentEmails).to.have.length(1);
  });

  it("mails a new code to the page that opens once the last one expired", async () => {
    const client = authorizedClient(user.accessToken);
    await client.post(ROUTE);
    const { emailValidationTokenLifetime } = getAuthConfig();
    const expired = await ageCode(user.userId, emailValidationTokenLifetime);

    await client.post(ROUTE, { keep_live_code: true });

    const { validationToken } = await storedUser(user.userId);
    expect(validationToken).to.not.equal(expired);
    expect(sentEmails).to.have.length(2);
  });

  it("replaces a live code when the user asks for another", async () => {
    const client = authorizedClient(user.accessToken);
    await client.post(ROUTE);
    const first = await ageCode(user.userId, 2 * MINUTE_MS);

    await client.post(ROUTE);

    const { validationToken } = await storedUser(user.userId);
    expect(validationToken).to.not.equal(first);
    expect(sentEmails).to.have.length(2);
  });

  sentAtOnceCases(() => user);
  failedMailCases(() => user);

  it("mails the code as HTML with its plain-text reading beside it", async () => {
    await authorizedClient(user.accessToken).post(ROUTE);
    expect(sentEmails[0]).to.include({ html: "<p>email</p>", text: "email" });
  });

  describe("the code sent back", () => {
    let code: string;

    const verify = (token: string) =>
      authorizedClient(user.accessToken).post(VERIFY_ROUTE, { token });
    const isValidated = async () => (await storedUser(user.userId)).isValidated;
    const requestCode = async (): Promise<string> => {
      await authorizedClient(user.accessToken).post(ROUTE);
      const { validationToken } = await storedUser(user.userId);
      if (!validationToken) throw new Error("No code was issued");
      return validationToken;
    };
    const tryWrong = async (count: number): Promise<void> => {
      for (let attempt = 0; attempt < count; attempt++) {
        const refused = await verify(WRONG_CODE);
        expect(refused.status, JSON.stringify(refused.data)).to.equal(
          HTTP_BAD_REQUEST,
        );
      }
    };

    beforeEach(async () => {
      code = await requestCode();
    });

    it("validates the account, even on the 10th try", async () => {
      await tryWrong(TRIES_PER_WINDOW - 1);
      const accepted = await verify(code);
      expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);
      expect(await isValidated()).to.equal(true);
    });

    it("is refused after 10 wrong tries, as is the next code", async () => {
      await tryWrong(TRIES_PER_WINDOW);
      const locked = await verify(code);
      expect(locked.status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect(locked.data).to.equal(TOO_MANY_TRIES);

      const stored = await storedUser(user.userId);
      stored.validationRequestedAt = new Date(Date.now() - WINDOW_MS / 2);
      await GetModel(UserModel).update(stored);
      const nextCode = await requestCode();
      expect(nextCode).to.not.equal(code);
      expect((await verify(nextCode)).status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect(await isValidated()).to.equal(false);
    });

    it("is accepted again once the window of the wrong tries ended", async () => {
      await tryWrong(TRIES_PER_WINDOW);
      await GetModel(SignInAttemptsModel)
        .table.getAll(user.userId, "userId")
        .update({ createdAt: new Date(Date.now() - WINDOW_MS) })
        .run();
      expect((await verify(code)).status).to.equal(HTTP_OK);
      expect(await isValidated()).to.equal(true);
    });
  });
});
