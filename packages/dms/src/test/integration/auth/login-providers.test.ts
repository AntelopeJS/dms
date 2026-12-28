import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  getExternalIdentities,
  linkExternalIdentity,
} from "@antelopejs/interface-dms/auth";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  TenantMemberModel,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance, AxiosResponse } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { getAuthConfig } from "../../../config";
import { removeTenantMember } from "../../../pages/members";
import {
  authorizedClient,
  parseAuthBody,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite, renderedEmails } from "../../helpers/emails";
import { dropPassword, seedUserInvite } from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";
import { parseBody } from "../../helpers/parse-body";
import {
  type GithubAccount,
  signInWithGithub,
  useGithubInSuite,
} from "../../helpers/provider-sign-in";
import {
  allowNextEmailCode,
  enableTotp,
  lastEmailedCode,
  MethodEnabledBody,
  TWO_FACTOR,
  verify,
} from "../../helpers/two-factor";

const PROVIDERS = pageRoutePath("/settings/user/security", "/providers");
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

const ChallengeBody = z.object({
  requires_2fa: z.literal(true),
  two_factor_token: z.string(),
  methods: z.array(z.string()),
  link_provider: z.string().optional(),
});
const ProvidersBody = z.array(
  z.object({ id: z.string(), name: z.string(), email: z.string() }),
);

let user: RegisteredUser;
let client: AxiosInstance;
let github: GithubAccount;

const linkedAccounts = async (userId = user.userId) =>
  (await getExternalIdentities(userId)).map(
    ({ providerAccountId }) => providerAccountId,
  );

async function setScene(): Promise<void> {
  renderedEmails.length = 0;
  await resetDatabase();
  user = await registerUser({ owner: true });
  client = authorizedClient(user.accessToken);
  github = { id: 4001, email: user.email };
}

async function emailCodeFor(token: string): Promise<string> {
  await allowNextEmailCode(user.userId);
  const sent = await createClient().post("/api/auth/request-2fa-email", {
    token,
  });
  expect(sent.status, JSON.stringify(sent.data)).to.equal(HTTP_OK);
  return lastEmailedCode();
}

/** Signs in with GitHub and gives the code the first sign-in asks for. */
async function linkGithub(account = github): Promise<string> {
  const { two_factor_token } = parseBody(
    ChallengeBody,
    await signInWithGithub(account),
  );
  const answer = await verify(
    two_factor_token,
    "email",
    await emailCodeFor(two_factor_token),
  );
  return parseAuthBody(answer).access_token;
}

describe("[integration] auth/first sign-in of a provider account", () => {
  captureEmailsInSuite();
  useGithubInSuite();
  beforeEach(setScene);

  it("binds the provider account once a code sent to the address comes back", async () => {
    const challenge = parseBody(ChallengeBody, await signInWithGithub(github));
    expect(challenge.methods).to.deep.equal(["email"]);
    expect(challenge.link_provider).to.equal("GitHub");
    expect(await linkedAccounts()).to.deep.equal([]);

    const code = await emailCodeFor(challenge.two_factor_token);
    const wrong = await verify(
      challenge.two_factor_token,
      "email",
      code === "000000" ? "000001" : "000000",
    );
    expect(wrong.status).to.equal(HTTP_UNAUTHORIZED);
    expect(await linkedAccounts()).to.deep.equal([]);

    const accepted = await verify(challenge.two_factor_token, "email", code);
    expect(parseAuthBody(accepted).user?._id).to.equal(user.userId);
    expect(await linkedAccounts()).to.deep.equal([String(github.id)]);
  });

  it("signs in at once with a provider account that is already bound", async () => {
    await linkGithub();
    const again = await signInWithGithub(github);
    expect(parseAuthBody(again).user?._id).to.equal(user.userId);
  });

  it("takes a code of the second factor when the account has one", async () => {
    await client.post(`${TWO_FACTOR}/enable-email`, {
      currentPassword: user.password,
    });
    const confirmed = await client.post(`${TWO_FACTOR}/confirm-email`, {
      code: await lastEmailedCode(),
    });
    const [backupCode] =
      parseBody(MethodEnabledBody, confirmed).backupCodes ?? [];

    const { two_factor_token } = parseBody(
      ChallengeBody,
      await signInWithGithub(github),
    );
    expect(await linkedAccounts()).to.deep.equal([]);
    const accepted = await verify(two_factor_token, "backup", backupCode ?? "");
    expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);
    expect(await linkedAccounts()).to.deep.equal([String(github.id)]);
  });

  it("binds at once when the instance turned the code off", async () => {
    getAuthConfig().oauth = {
      ...getAuthConfig().oauth,
      confirmLinkByCode: false,
    };
    const answer = await signInWithGithub(github);
    expect(parseAuthBody(answer).user?._id).to.equal(user.userId);
    expect(await linkedAccounts()).to.deep.equal([String(github.id)]);
  });

  for (const isLinkEmailed of [true, false]) {
    it(`${isLinkEmailed ? "asks no code for an emailed invitation" : "joins after the code for a copied invitation link"}`, async () => {
      await registerUser({ owner: true });
      await removeTenantMember(DEFAULT_TENANT_ID, user.userId);
      const { token } = await seedUserInvite({
        email: user.email,
        owner: true,
        isLinkEmailed,
      });
      let answer = await signInWithGithub(github, token);
      if (!isLinkEmailed) {
        const { two_factor_token } = parseBody(ChallengeBody, answer);
        const code = await emailCodeFor(two_factor_token);
        answer = await verify(two_factor_token, "email", code);
      }
      const members = await authorizedClient(
        parseAuthBody(answer).access_token,
      ).get("/api/tables/members/list");
      expect(members.status).to.equal(HTTP_OK);
    });
  }
});

describe("[integration] auth/an invitation a provider sign-in carries to an account with a second factor", () => {
  captureEmailsInSuite();
  useGithubInSuite();
  let backupCode: string;

  const joined = async () =>
    !!(await GetModel(TenantMemberModel, DEFAULT_TENANT_ID).getByUser(
      user.userId,
    ));
  const pendingInvites = async () =>
    (await GetModel(UserInviteModel, DEFAULT_TENANT_ID).getAll()).length;

  beforeEach(async () => {
    await setScene();
    const { backupCodes } = await enableTotp(client, user);
    backupCode = backupCodes[0] ?? "";
    await registerUser({ owner: true });
    await removeTenantMember(DEFAULT_TENANT_ID, user.userId);
  });

  for (const isBound of [true, false]) {
    it(`joins and spends it only after the code, with a provider ${isBound ? "bound before" : "that signs in for the first time"} (fails when the callback accepts it)`, async () => {
      const address = isBound ? "octo@provider.test" : user.email;
      if (isBound)
        await linkExternalIdentity(user.userId, {
          provider: "github",
          providerAccountId: String(github.id),
          email: address,
        });
      const { token } = await seedUserInvite({ email: address });

      const challenge = parseBody(
        ChallengeBody,
        await signInWithGithub({ ...github, email: address }, token),
      );
      expect([await joined(), await pendingInvites()]).to.deep.equal([
        false,
        1,
      ]);
      expect(await linkedAccounts()).to.have.length(isBound ? 1 : 0);
      expect(challenge.link_provider).to.equal(isBound ? undefined : "GitHub");

      const answer = await verify(
        challenge.two_factor_token,
        "backup",
        backupCode,
      );
      expect(parseAuthBody(answer).user?._id).to.equal(user.userId);
      expect([await joined(), await pendingInvites()]).to.deep.equal([true, 0]);
      expect(await linkedAccounts()).to.deep.equal([String(github.id)]);
    });
  }
});

describe("[integration] auth/unlinking a provider account", () => {
  captureEmailsInSuite();
  useGithubInSuite();
  beforeEach(setScene);

  const listed = async () =>
    parseBody(ProvidersBody, await client.get(PROVIDERS));
  const unlink = (body: Record<string, string>): Promise<AxiosResponse> =>
    client.post(`${PROVIDERS}/unlink`, body);

  it("ends its sign-in and the other sessions, after the password", async () => {
    const throughGithub = await linkGithub();
    const [provider] = await listed();
    expect(provider).to.include({ name: "GitHub", email: user.email });
    const id = provider?.id ?? "";

    const refused = await unlink({ id });
    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(await linkedAccounts()).to.have.length(1);

    const unlinked = await unlink({ id, currentPassword: user.password });
    expect(unlinked.status, JSON.stringify(unlinked.data)).to.equal(HTTP_OK);
    expect(await linkedAccounts()).to.deep.equal([]);
    const session = await authorizedClient(throughGithub).get("/api/auth/me");
    expect(session.status).to.equal(HTTP_UNAUTHORIZED);
    parseBody(ChallengeBody, await signInWithGithub(github));
  });

  it("does not unlink the provider of someone else", async () => {
    await linkGithub();
    const [provider] = await listed();
    const other = await registerUser();
    const answer = await authorizedClient(other.accessToken).post(
      `${PROVIDERS}/unlink`,
      { id: provider?.id, currentPassword: other.password },
    );
    expect(answer.status).to.equal(HTTP_NOT_FOUND);
    expect(await linkedAccounts()).to.have.length(1);
  });

  it("keeps the last provider of an account without a password", async () => {
    client = authorizedClient(await linkGithub());
    await linkGithub({ ...github, id: 4002 });
    client = authorizedClient(
      parseAuthBody(await signInWithGithub(github)).access_token,
    );
    await dropPassword(user.userId);
    const [first, second] = await listed();

    const asked = await unlink({ id: first?.id ?? "" });
    expect(asked.data).to.equal("error.proof_code_required");
    await allowNextEmailCode(user.userId);
    await client.post(`${TWO_FACTOR}/request-email-code`);
    const code = await lastEmailedCode();
    const unlinked = await unlink({ id: first?.id ?? "", code });
    expect(unlinked.status, JSON.stringify(unlinked.data)).to.equal(HTTP_OK);

    client = authorizedClient(
      parseAuthBody(await signInWithGithub({ ...github, id: 4002 }))
        .access_token,
    );
    const last = await unlink({ id: second?.id ?? "" });
    expect([last.status, last.data]).to.deep.equal([
      HTTP_CONFLICT,
      "error.last_login_method",
    ]);
  });
});
