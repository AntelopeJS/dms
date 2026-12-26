import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { assert, expect } from "chai";
import { applyConfig, getAuthConfig } from "../../../config";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite, sentEmails } from "../../helpers/emails";

const ROUTE = "/api/auth/request-email-verification";
const HTTP_MULTIPLE_CHOICES = 300;
const MINUTE_MS = 60 * 1000;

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

  it("mails the code as HTML with its plain-text reading beside it", async () => {
    await authorizedClient(user.accessToken).post(ROUTE);
    expect(sentEmails[0]).to.include({ html: "<p>email</p>", text: "email" });
  });
});
