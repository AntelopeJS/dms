import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { applyAiConfig } from "../../../config";
import { restoreAiConfig } from "../../helpers/action-tools";
import {
  linkClaude,
  unlinkMemberAi,
} from "../../../implementations/dms/services";
import {
  GetMemberAiState,
  readCredentialForCaller,
} from "../../../implementations/dms/ai";
import { fakeClaudeSecret } from "../../helpers/fake-credentials";

const MEMBER = "ai-access-member";
const OUTSIDER = "ai-access-outsider";
const SECRET = fakeClaudeSecret("oauth-token", "access");

const asAssistant = async () => "@antelopejs/dms-assistant";
const asOther = async () => "@antelopejs/dms";

async function insertUser(id: string, owner = false): Promise<void> {
  await GetModel(UserModel).insert({
    _id: id,
    email: `${id}@test.local`,
    name: id,
    authKey: `${id}-key`,
    isValidated: true,
    language: "en",
    password: null,
    owner,
  });
}

describe("[unit] the member AI credential read", () => {
  before(async () => {
    await insertUser(MEMBER);
    await insertUser(OUTSIDER);
    await GetModel(TenantMemberModel, DEFAULT_TENANT_ID).insert({
      _id: "ai-access-membership",
      userId: MEMBER,
      roleIds: [],
      isTenantOwner: false,
      joinedAt: new Date(),
      invitedBy: null,
    });
    await linkClaude(MEMBER, "oauth-token", SECRET);
    await linkClaude(OUTSIDER, "oauth-token", SECRET);
  });

  afterEach(() => {
    restoreAiConfig();
  });

  after(async () => {
    await unlinkMemberAi(MEMBER);
    await unlinkMemberAi(OUTSIDER);
  });

  it("answers the assistant module with the member's credential (fails if the caller check rejects the assistant)", async () => {
    const credential = await readCredentialForCaller(
      "assistant-ok",
      MEMBER,
      DEFAULT_TENANT_ID,
      asAssistant,
    );

    expect(credential).to.deep.equal({
      provider: "claude",
      kind: "oauth-token",
      secret: SECRET,
    });
  });

  it("refuses a caller whose package is not dms-assistant, or that is unknown (fails if any module can read a credential)", async () => {
    const refused = (caller: string | undefined) =>
      readCredentialForCaller(caller, MEMBER, DEFAULT_TENANT_ID, asOther).then(
        () => "answered",
        (error: unknown) => (error instanceof Error ? "refused" : "other"),
      );

    expect(await refused("some-other-module")).to.equal("refused");
    expect(await refused(undefined)).to.equal("refused");
  });

  it("answers undefined when the subscription is the server's (fails if a member's credential is handed out under `server`)", async () => {
    applyAiConfig({ subscription: "server" }, false);

    expect(
      await readCredentialForCaller(
        "assistant-server",
        MEMBER,
        DEFAULT_TENANT_ID,
        asAssistant,
      ),
    ).to.equal(undefined);
  });

  it("answers undefined for a user who is not a member of the tenant (fails if the tenant is not checked)", async () => {
    expect(
      await readCredentialForCaller(
        "assistant-outsider",
        OUTSIDER,
        DEFAULT_TENANT_ID,
        asAssistant,
      ),
    ).to.equal(undefined);
  });
});

describe("[unit] the member AI state", () => {
  const OWNER = "ai-state-owner";
  const PLAIN = "ai-state-plain";

  before(async () => {
    await insertUser(OWNER, true);
    await insertUser(PLAIN);
    await linkClaude(PLAIN, "api-key", fakeClaudeSecret("api-key", "state"));
  });

  afterEach(() => {
    restoreAiConfig();
  });

  after(async () => {
    await unlinkMemberAi(PLAIN);
  });

  it("grants read and act from the configuration and the member's permissions (fails if the config alone decides, or a member without the permissions reads)", async () => {
    applyAiConfig({ analyst: "data", actions: true }, false);

    expect(await GetMemberAiState(OWNER, DEFAULT_TENANT_ID)).to.deep.equal({
      read: "data",
      act: true,
      subscription: "member",
      linked: undefined,
    });
    expect(await GetMemberAiState(PLAIN, DEFAULT_TENANT_ID)).to.deep.equal({
      read: false,
      act: false,
      subscription: "member",
      linked: "claude",
    });
  });

  it("keeps act off while Read is set to structure, even with actions on (fails if act ignores the Read level that offers no action)", async () => {
    applyAiConfig({ analyst: "structure", actions: true }, false);

    expect(await GetMemberAiState(OWNER, DEFAULT_TENANT_ID)).to.include({
      read: "structure",
      act: false,
    });
  });

  it("turns act off when the configuration does, for a member who holds the permission (fails if the permission alone grants act)", async () => {
    applyAiConfig({ analyst: "structure", actions: false }, false);

    expect(await GetMemberAiState(OWNER, DEFAULT_TENANT_ID)).to.include({
      read: "structure",
      act: false,
    });
  });
});
