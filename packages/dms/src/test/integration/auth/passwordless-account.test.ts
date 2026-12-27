import { createHash } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import type { AxiosInstance, AxiosResponse } from "axios";
import { assert, expect } from "chai";
import { SystemStateModel } from "../../../db";
import { resolveOAuthUser } from "../../../routes/oauth";
import { generateAuthKey } from "../../../utils";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite } from "../../helpers/emails";
import { createClient } from "../../helpers/http";
import { sessionAccessToken } from "../../helpers/session-token";
import {
  allowNextEmailCode,
  lastEmailedCode,
  TWO_FACTOR,
} from "../../helpers/two-factor";

const SECURITY = pageRoutePath("/settings/user/security");
const PROFILE = pageRoutePath("/settings/user/profile");
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const EMAIL = "camille@provider.test";
const NEW_EMAIL = "camille.laurent@provider.test";
const FIRST_PASSWORD = "FirstPassw0rd!";
const PREVIOUS_HOLDER_PASSWORD = "Squatter1!";
const INVALID_CURRENT_PASSWORD = "error.invalid_current_password";
const PASSWORD_NOT_SET = "error.password_not_set";
const TEST_TIMEOUT_MS = 20_000;

const HASH_OF_NULL =
  "$scrypt$ln=15,r=8,p=3$Sqs2iqLERn2XtN4T2ctEKg$EEQMtZgvePBBsYIJQGuAWz5A77KPrrdRwa0IJolPLio";

async function signUpWithProvider(): Promise<void> {
  await resolveOAuthUser(GetModel(UserModel), {
    provider: "google",
    identity: {
      providerAccountId: "camille-1",
      email: EMAIL,
      isEmailVerified: true,
      name: "Camille",
    },
    policy: { allowAccountCreation: true, linkByVerifiedEmail: true },
    hasValidInvitation: true,
  });
}

async function insertAccount(isValidated: boolean): Promise<string> {
  const [id] = await GetModel(UserModel).insert({
    name: "Camille",
    email: EMAIL,
    password: PREVIOUS_HOLDER_PASSWORD,
    authKey: generateAuthKey(),
    isValidated,
    owner: false,
    language: "en",
  });
  assert.isString(id);
  return id;
}

async function claimWithProvider(): Promise<void> {
  await insertAccount(false);
  await signUpWithProvider();
}

function storeRowHolding(password: string | null) {
  return async (): Promise<void> => {
    const user = await GetModel(UserModel).get(await insertAccount(true));
    assert.exists(user);
    await GetModel(UserModel).update(
      Object.assign(user, { _internal: { meta: {}, data: { password } } }),
    );
  };
}

function expectAnswer(
  response: AxiosResponse,
  status: number,
  body?: string,
): void {
  expect(response.status, JSON.stringify(response.data)).to.equal(status);
  if (body !== undefined) expect(response.data).to.equal(body);
}

function signIn(password: string): Promise<AxiosResponse> {
  return createClient().post("/api/auth/login", { email: EMAIL, password });
}

async function signedInClient(): Promise<AxiosInstance> {
  const user = await GetModel(UserModel).getByEmail(EMAIL);
  assert.exists(user);
  await applyTenantOwnership(GetModel(UserModel), user._id, DEFAULT_TENANT_ID, {
    roleIds: [],
    isTenantOwner: false,
  });
  return authorizedClient(await sessionAccessToken(DEFAULT_TENANT_ID, user));
}

async function emailedCode(client: AxiosInstance): Promise<string> {
  const user = await GetModel(UserModel).getByEmail(EMAIL);
  assert.exists(user);
  await allowNextEmailCode(user._id);
  expectAnswer(
    await client.post(`${TWO_FACTOR}/request-email-code`, {}),
    HTTP_OK,
  );
  return lastEmailedCode();
}

function onboardInSuite(): void {
  beforeEach(async () => {
    await resetDatabase();
    await GetModel(SystemStateModel).insert({
      has_onboarded: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await registerUser({ owner: true });
  });
}

describe("[integration] auth/account without a password", function () {
  this.timeout(TEST_TIMEOUT_MS);

  captureEmailsInSuite();
  onboardInSuite();

  const passwordless: [string, () => Promise<void>][] = [
    ["stored with no password", storeRowHolding(null)],
    ["stored with the hash of null", storeRowHolding(HASH_OF_NULL)],
    ["created by a login provider", signUpWithProvider],
    ["claimed by a login provider", claimWithProvider],
  ];
  for (const [name, store] of passwordless) {
    describe(`an account ${name}`, () => {
      let client: AxiosInstance;

      beforeEach(async () => {
        await store();
        client = await signedInClient();
      });

      it("reads as having no password on the Security page, in the export and before a deletion", async () => {
        const overview = await client.get(SECURITY);
        const exported = await client.get(`${PROFILE}/account-export`);
        const deletion = await client.get(`${PROFILE}/account-deletion`);

        expect(overview.data.hasPassword).to.equal(false);
        expect(exported.data.profile.hasPassword).to.equal(false);
        expect(deletion.data.hasPassword).to.equal(false);
      });

      it("sets a first password, then changes its e-mail with it", async () => {
        expectAnswer(
          await client.post(`${SECURITY}/email`, {
            email: NEW_EMAIL,
            currentPassword: FIRST_PASSWORD,
          }),
          HTTP_BAD_REQUEST,
          PASSWORD_NOT_SET,
        );
        expectAnswer(
          await client.post(`${SECURITY}/password`, {
            password: FIRST_PASSWORD,
            code: await emailedCode(client),
          }),
          HTTP_OK,
        );

        expect((await signIn(FIRST_PASSWORD)).status).to.equal(HTTP_OK);
        const signedIn = await signedInClient();
        expect((await signedIn.get(SECURITY)).data.hasPassword).to.equal(true);
        expectAnswer(
          await signedIn.post(`${SECURITY}/password`, {
            password: PREVIOUS_HOLDER_PASSWORD,
          }),
          HTTP_BAD_REQUEST,
          INVALID_CURRENT_PASSWORD,
        );
        expectAnswer(
          await signedIn.post(`${SECURITY}/email`, {
            email: NEW_EMAIL,
            currentPassword: FIRST_PASSWORD,
          }),
          HTTP_OK,
        );
      });

      it("sets up a second factor", async () => {
        expectAnswer(
          await client.post(`${SECURITY}/two-factor/enable-totp`, {
            code: await emailedCode(client),
          }),
          HTTP_OK,
        );
      });

      it("is deleted with a code sent to its e-mail", async () => {
        expectAnswer(
          await client.post(`${PROFILE}/account-deletion`, {
            confirmation: EMAIL,
            code: await emailedCode(client),
          }),
          HTTP_OK,
        );
      });
    });
  }

  it("refuses the previous holder's password once a login provider claimed the account", async () => {
    await insertAccount(false);
    expect((await signIn(PREVIOUS_HOLDER_PASSWORD)).status).to.equal(HTTP_OK);
    await signUpWithProvider();
    expect((await signIn(PREVIOUS_HOLDER_PASSWORD)).status).to.equal(
      HTTP_UNAUTHORIZED,
    );
  });

  it("still asks an account with a password for it before each change", async () => {
    await insertAccount(true);
    const client = await signedInClient();

    expect((await client.get(SECURITY)).data.hasPassword).to.equal(true);
    const changes: [string, object][] = [
      [`${SECURITY}/password`, { password: FIRST_PASSWORD }],
      [`${SECURITY}/two-factor/enable-totp`, {}],
      [`${SECURITY}/two-factor/enable-email`, {}],
      [`${PROFILE}/account-deletion`, { confirmation: EMAIL }],
    ];
    for (const [route, body] of changes) {
      expectAnswer(
        await client.post(route, body),
        HTTP_BAD_REQUEST,
        INVALID_CURRENT_PASSWORD,
      );
    }
  });
});

describe("[integration] auth/the hash that tells a password from none", function () {
  this.timeout(TEST_TIMEOUT_MS);

  onboardInSuite();

  let hashes = 0;

  beforeEach(() => {
    hashes = 0;
    Object.defineProperty(User.prototype, "testHashAsync", {
      configurable: true,
      async value(this: User, field: "password", candidate: string | null) {
        hashes += 1;
        return this.testHash(field, candidate);
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(User.prototype, "testHashAsync");
  });

  async function readHasPassword(client: AxiosInstance): Promise<boolean> {
    const { data } = await client.get<{ hasPassword: boolean }>(SECURITY);
    return data.hasPassword;
  }

  it("runs once per stored password, for reads made at once and later", async () => {
    await insertAccount(true);
    const client = await signedInClient();

    const together = await Promise.all([
      readHasPassword(client),
      readHasPassword(client),
      readHasPassword(client),
    ]);

    expect(together).to.deep.equal([true, true, true]);
    expect(await readHasPassword(client)).to.equal(true);
    expect(hashes).to.equal(1);
  });

  it("runs again for the password stored next", async () => {
    const userModel = GetModel(UserModel);
    const user = await userModel.get(await insertAccount(true));
    assert.exists(user);
    const client = await signedInClient();
    expect(await readHasPassword(client)).to.equal(true);

    await user.setHashAsync("password", null);
    await userModel.update(user);
    expect(await readHasPassword(client)).to.equal(false);

    await user.setHashAsync("password", FIRST_PASSWORD);
    await userModel.update(user);
    expect(await readHasPassword(client)).to.equal(true);
  });

  it("is not remembered for a hash older than scrypt, whose salt is elsewhere in the row (fails when the stored text alone decides)", async () => {
    const salt = "salt-of-this-row";
    const olderHashOfNull = createHash("sha256")
      .update(`${salt}null`)
      .digest("base64");
    const userModel = GetModel(UserModel);
    const id = await insertAccount(true);
    const client = await signedInClient();
    const readWithSalt = async (rowSalt: string): Promise<boolean> => {
      const user = await userModel.get(id);
      assert.exists(user);
      const _internal = {
        meta: { HashModifier: { salt: rowSalt } },
        data: { password: olderHashOfNull },
      };
      await userModel.update(Object.assign(user, { _internal }));
      return readHasPassword(client);
    };

    expect(await readWithSalt(salt)).to.equal(false);
    expect(await readWithSalt("salt-of-another-row")).to.equal(true);
  });

  it("does not run after a sign-in with the password", async () => {
    await insertAccount(true);
    expect((await signIn(PREVIOUS_HOLDER_PASSWORD)).status).to.equal(HTTP_OK);
    const hashesOfSignIn = hashes;

    expect(await readHasPassword(await signedInClient())).to.equal(true);
    expect(hashes).to.equal(hashesOfSignIn);
  });
});
