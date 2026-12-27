import { HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  SessionModel,
  type User,
  UserExternalIdentityModel,
} from "@antelopejs/interface-dms/auth/db";
import { signup } from "../../routes/authentication";
import { seedUserInvite } from "../helpers/fixtures";
import { SingleAccountUserModel } from "../helpers/recording-user-model";
import { userFixture } from "../helpers/user-fixture";

const HTTP_BAD_REQUEST = 400;
const EMAIL_TAKEN = "error.email_already_used";
const EMAILED_LINK_REQUIRED = "error.invite_email_link_required";
const INVALID_TOKEN = "error.invalid_token";

const WORKSPACE_ID = "signup-guard-workspace";
const UNKNOWN_INVITE_TOKEN = "00000000-0000-0000-0000-000000000000";
const INVITEE_NAME = "Invitee";
const INVITEE_PASSWORD = "InviteePassw0rd!";
const HOLDER_NAME = "Rightful Holder";
const HOLDER_PASSWORD = "holder-password-hash";
const HOLDER_AUTH_KEY = "holder-auth-key";
const USER_AGENT = "signup-guard-test";
const IP = "127.0.0.1";

interface SignupAttempt {
  error: unknown;
  updatedUsers: User[];
}

function buildAccount(id: string, email: string, isValidated: boolean): User {
  return userFixture({
    _id: id,
    email,
    name: HOLDER_NAME,
    password: HOLDER_PASSWORD,
    authKey: HOLDER_AUTH_KEY,
    isValidated,
    language: "en",
  });
}

async function joinWorkspace(userId: string): Promise<void> {
  await GetModel(TenantMemberModel, WORKSPACE_ID).insert({
    _id: `${WORKSPACE_ID}:${userId}`,
    userId,
    roleIds: [],
    isTenantOwner: false,
    joinedAt: new Date(),
    invitedBy: null,
  });
}

/**
 * Run the signup route against an existing account and report what came back.
 * A signup the guard lets through runs to its very end, where it mints tokens
 * through an interface no unit harness serves — so the writes it performed on
 * the way, not its return value, are what tell the guard let it through.
 */
async function attemptSignup(
  existingUser: User,
  token: string,
  claimedEmail: string = existingUser.email,
  lang?: string,
): Promise<SignupAttempt> {
  const userModel = new SingleAccountUserModel(existingUser);
  const { updated: updatedUsers } = userModel;

  try {
    await signup(
      userModel,
      GetModel(SessionModel),
      {
        name: INVITEE_NAME,
        email: claimedEmail,
        password: INVITEE_PASSWORD,
        lang,
        token,
      },
      USER_AGENT,
      { ip: IP },
    );
  } catch (error: unknown) {
    return { error, updatedUsers };
  }
  return { error: undefined, updatedUsers };
}

/** The row the signup wrote over `draft`. */
function writtenDraft(attempt: SignupAttempt, draft: User): User {
  const written = attempt.updatedUsers.find((user) => user._id === draft._id);
  if (!written) expect.fail(`signup wrote nothing over ${draft._id}`);
  return written;
}

/** Signs up over `draft` while the database refuses to write the account. */
async function expectWriteFailure(draft: User, token: string): Promise<void> {
  const failure = new Error("the account could not be written");
  const userModel = new SingleAccountUserModel(draft);
  userModel.update = () => Promise.reject(failure);
  const outcome = await signup(
    userModel,
    GetModel(SessionModel),
    {
      name: INVITEE_NAME,
      email: draft.email,
      password: INVITEE_PASSWORD,
      token,
    },
    USER_AGENT,
    { ip: IP },
  ).catch((error: unknown) => error);
  expect(outcome).to.equal(failure);
}

function expectRefusal(attempt: SignupAttempt, message: string): void {
  const refusal = attempt.error;
  if (!IsHTTPResult(refusal)) {
    expect.fail("expected an HTTPResult refusal");
  }
  expect(refusal.getStatus()).to.equal(HTTP_BAD_REQUEST);
  expect(refusal.getBody()).to.equal(message);
}

describe("[unit] auth/signup — overwriting an existing account", () => {
  it("refuses an unvalidated account that belongs to a workspace through a copied link", async () => {
    const provisioned = buildAccount(
      "signup-guard-provisioned",
      "provisioned@acme.dev",
      false,
    );
    const heldPassword = provisioned.password;
    await joinWorkspace(provisioned._id);
    const { token } = await seedUserInvite({
      email: provisioned.email,
      isLinkEmailed: false,
    });

    const attempt = await attemptSignup(provisioned, token);

    expectRefusal(attempt, EMAILED_LINK_REQUIRED);
    expect(attempt.updatedUsers).to.deep.equal([]);
    expect(provisioned.name).to.equal(HOLDER_NAME);
    expect(provisioned.password).to.equal(heldPassword);
    expect(provisioned.authKey).to.equal(HOLDER_AUTH_KEY);
  });

  it("refuses the same address claimed in another case", async () => {
    const provisioned = buildAccount(
      "signup-guard-mixed-case",
      "mixed-case@acme.dev",
      false,
    );
    await joinWorkspace(provisioned._id);
    const { token } = await seedUserInvite({
      email: provisioned.email,
      isLinkEmailed: false,
    });

    const attempt = await attemptSignup(
      provisioned,
      token,
      "Mixed-Case@Acme.dev",
    );

    expectRefusal(attempt, EMAILED_LINK_REQUIRED);
    expect(attempt.updatedUsers).to.deep.equal([]);
  });

  it("keeps refusing a validated account", async () => {
    const validated = buildAccount(
      "signup-guard-validated",
      "validated@acme.dev",
      true,
    );
    const { token } = await seedUserInvite({ email: validated.email });

    const attempt = await attemptSignup(validated, token);

    expectRefusal(attempt, EMAIL_TAKEN);
    expect(attempt.updatedUsers).to.deep.equal([]);
  });

  it("still takes over a genuine draft: unvalidated and in no workspace", async () => {
    const draft = buildAccount("signup-guard-draft", "draft@acme.dev", false);
    const { token } = await seedUserInvite({ email: draft.email });

    const attempt = await attemptSignup(draft, token);

    expect(attempt.error).to.not.be.instanceOf(HTTPResult);
    expect(attempt.updatedUsers.map((user) => user.name)).to.include(
      INVITEE_NAME,
    );
    expect(writtenDraft(attempt, draft).authKey).to.not.equal(HOLDER_AUTH_KEY);
  });

  it("stores the taken-over draft under the canonical address", async () => {
    const draft = buildAccount(
      "signup-guard-draft-case",
      "draft-case@acme.dev",
      false,
    );
    const { token } = await seedUserInvite({ email: draft.email });

    const attempt = await attemptSignup(draft, token, "Draft-Case@Acme.dev");

    expect(writtenDraft(attempt, draft).email).to.equal("draft-case@acme.dev");
  });

  it("takes over a draft in the invitation's language when none is chosen", async () => {
    const draft = buildAccount(
      "signup-guard-draft-language",
      "draft-language@acme.dev",
      false,
    );
    const { token } = await seedUserInvite({
      email: draft.email,
      language: "fr",
    });

    const attempt = await attemptSignup(draft, token);

    expect(writtenDraft(attempt, draft).language).to.equal("fr");
  });

  it("keeps the language the invitee chose over the invitation's", async () => {
    const draft = buildAccount(
      "signup-guard-draft-chosen-language",
      "draft-chosen-language@acme.dev",
      false,
    );
    const { token } = await seedUserInvite({
      email: draft.email,
      language: "fr",
    });

    const attempt = await attemptSignup(draft, token, draft.email, "en");

    expect(writtenDraft(attempt, draft).language).to.equal("en");
  });

  it("settles the invitation before disclosing that the address is taken", async () => {
    const provisioned = buildAccount(
      "signup-guard-probed",
      "probed@acme.dev",
      false,
    );
    await joinWorkspace(provisioned._id);

    const attempt = await attemptSignup(provisioned, UNKNOWN_INVITE_TOKEN);

    expectRefusal(attempt, INVALID_TOKEN);
  });
});

describe("[unit] auth/signup — a taken-over draft that cannot be written", () => {
  it("leaves its earlier provider account unbound", async () => {
    const draft = buildAccount(
      "signup-guard-draft-bound",
      "draft-bound@acme.dev",
      false,
    );
    const identities = GetModel(UserExternalIdentityModel);
    await identities.insert({
      _id: "google:signup-guard-earlier",
      userId: draft._id,
      provider: "google",
      providerAccountId: "signup-guard-earlier",
      email: "earlier@acme.dev",
      createdAt: new Date(),
      lastLoginAt: new Date(),
    });
    const { token } = await seedUserInvite({ email: draft.email });

    await expectWriteFailure(draft, token);

    expect(await identities.getByUserId(draft._id)).to.deep.equal([]);
  });
});
