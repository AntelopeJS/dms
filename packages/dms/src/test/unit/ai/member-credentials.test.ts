import { GetModel } from "@antelopejs/interface-database-decorators";
import { assert, expect } from "chai";
import { applyConfig, getAuthConfig } from "../../../config";
import { MemberAiCredentialModel } from "../../../db";
import {
  AiCredentialRefusal,
  finishCodexSignIn,
  linkClaude,
  memberAiSubscription,
  readMemberAiCredential,
  startCodexSignIn,
  unlinkMemberAi,
} from "../../../implementations/dms/services";
import { fakeClaudeSecret } from "../../helpers/fake-credentials";

const USER = "member-ai-user";
const CLAUDE_TOKEN = fakeClaudeSecret("oauth-token", "secret-value");
const MINUTE_MS = 60 * 1000;
const TOKEN_URL = "https://auth.openai.com/oauth/token";

interface Call {
  url: string;
  body: string;
  contentType: string | null;
}

const ID_TOKEN = `h.${Buffer.from(
  JSON.stringify({
    "https://api.openai.com/auth": { chatgpt_account_id: "acct-1" },
  }),
).toString("base64url")}.s`;

/** A `fetch` that answers each call with the next response and records the calls. */
function stubFetch(...responses: Array<() => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push({
      url: String(input),
      body: await new Response(init?.body).text(),
      contentType: new Headers(init?.headers).get("Content-Type"),
    });
    const next = responses[calls.length - 1];
    if (next === undefined) throw new Error("unexpected fetch");
    return next();
  };
  return { fetchImpl, calls };
}

function tokens(expiresIn: number, refresh = "refresh-1", access = "access-1") {
  return () =>
    Response.json({
      access_token: access,
      refresh_token: refresh,
      id_token: ID_TOKEN,
      expires_in: expiresIn,
    });
}

async function signIn(fetchImpl: typeof fetch): Promise<void> {
  const { url } = await startCodexSignIn(USER);
  const state = new URL(url).searchParams.get("state");
  await finishCodexSignIn(
    USER,
    `http://localhost:1455/auth/callback?code=abc&state=${state}`,
    fetchImpl,
  );
}

async function refusal(action: Promise<unknown>): Promise<AiCredentialRefusal> {
  try {
    await action;
  } catch (error: unknown) {
    assert.instanceOf(error, AiCredentialRefusal);
    return error;
  }
  throw new Error("expected a refusal");
}

const model = () => GetModel(MemberAiCredentialModel);

function unlinkAfterEach(): void {
  afterEach(async () => {
    await unlinkMemberAi(USER);
  });
}

describe("[unit] member AI credentials: Claude", () => {
  unlinkAfterEach();

  it("stores a Claude token encrypted and reads it back (fails if it is stored in the clear or not decrypted)", async () => {
    await linkClaude(USER, "oauth-token", `  ${CLAUDE_TOKEN}\n`);

    const row = await model().find(USER);
    expect(JSON.stringify(row)).to.not.contain(CLAUDE_TOKEN);
    expect(await readMemberAiCredential(USER)).to.deep.equal({
      provider: "claude",
      kind: "oauth-token",
      secret: CLAUDE_TOKEN,
    });
    expect(await memberAiSubscription(USER)).to.include({
      provider: "claude",
      kind: "oauth-token",
    });
  });

  it("reads a payload encrypted under another jwtSecret as not linked (fails if a stale key still decrypts or the read throws)", async () => {
    await linkClaude(USER, "oauth-token", CLAUDE_TOKEN);
    const original = getAuthConfig().jwtSecret;

    applyConfig({
      auth: { ...getAuthConfig(), jwtSecret: "another-jwt-secret" },
    });
    try {
      expect(await memberAiSubscription(USER)).to.equal(undefined);
      expect(await readMemberAiCredential(USER)).to.equal(undefined);
    } finally {
      applyConfig({ auth: { ...getAuthConfig(), jwtSecret: original } });
    }
    expect((await memberAiSubscription(USER))?.provider).to.equal("claude");
  });

  it("refuses a Claude secret with the other kind's prefix (fails if the prefix is not checked per kind)", async () => {
    const asToken = await refusal(
      linkClaude(USER, "oauth-token", fakeClaudeSecret("api-key", "x")),
    );
    const asKey = await refusal(linkClaude(USER, "api-key", CLAUDE_TOKEN));

    expect(asToken.code).to.equal("invalid-secret");
    expect(asKey.code).to.equal("invalid-secret");
    expect(asKey.message).to.not.contain(CLAUDE_TOKEN);
    expect(await memberAiSubscription(USER)).to.equal(undefined);
  });

  it("answers whether unlinking removed a credential (fails if it is always true)", async () => {
    await linkClaude(USER, "oauth-token", CLAUDE_TOKEN);

    expect(await unlinkMemberAi(USER)).to.equal(true);
    expect(await unlinkMemberAi(USER)).to.equal(false);
  });
});

describe("[unit] member AI credentials: Codex sign-in", () => {
  unlinkAfterEach();

  it("starts a PKCE sign-in and finishes it with the pasted address (fails if the exchange omits the verifier or the account id is not read)", async () => {
    const { url } = await startCodexSignIn(USER);
    const params = new URL(url).searchParams;
    expect(params.get("code_challenge_method")).to.equal("S256");
    expect(params.get("client_id")).to.equal("app_EMoamEEZ73f0CkXaXp7hrann");
    expect(params.get("redirect_uri")).to.equal(
      "http://localhost:1455/auth/callback",
    );
    const { fetchImpl, calls } = stubFetch(tokens(3600));

    await finishCodexSignIn(
      USER,
      ` http://localhost:1455/auth/callback?code=abc&state=${params.get("state")}\n`,
      fetchImpl,
    );

    const sent = new URLSearchParams(calls[0].body);
    expect(calls[0].url).to.equal(TOKEN_URL);
    expect(calls[0].contentType).to.equal("application/x-www-form-urlencoded");
    expect(sent.get("grant_type")).to.equal("authorization_code");
    expect(sent.get("code")).to.equal("abc");
    expect(sent.get("code_verifier")).to.have.length.greaterThan(20);
    const credential = await readMemberAiCredential(USER, fetchImpl);
    expect(credential).to.include({
      provider: "codex",
      accessToken: "access-1",
      accountId: "acct-1",
    });
    expect(calls).to.have.length(1);
  });

  it("refuses a pasted address with a wrong state, no code, an expired attempt or no attempt (fails if any of them reaches the token endpoint)", async () => {
    const { fetchImpl, calls } = stubFetch();
    expect(
      (await refusal(finishCodexSignIn(USER, "not a url", fetchImpl))).code,
    ).to.equal("invalid-url");
    expect(
      (
        await refusal(
          finishCodexSignIn(
            USER,
            "http://localhost:1455/auth/callback?code=a&state=b",
            fetchImpl,
          ),
        )
      ).code,
    ).to.equal("no-sign-in");

    const { url } = await startCodexSignIn(USER);
    const state = new URL(url).searchParams.get("state");
    const wrong = await refusal(
      finishCodexSignIn(
        USER,
        "http://localhost:1455/auth/callback?code=a&state=wrong",
        fetchImpl,
      ),
    );
    const noCode = await refusal(
      finishCodexSignIn(
        USER,
        `http://localhost:1455/auth/callback?state=${state}`,
        fetchImpl,
      ),
    );
    const row = await model().find(USER);
    if (!row) throw new Error("missing row");
    await model().compareAndSet(row, {
      pendingExpiresAt: new Date(Date.now() - MINUTE_MS),
    });
    const expired = await refusal(
      finishCodexSignIn(
        USER,
        `http://localhost:1455/auth/callback?code=a&state=${state}`,
        fetchImpl,
      ),
    );

    expect([wrong.code, noCode.code, expired.code]).to.deep.equal([
      "state-mismatch",
      "invalid-url",
      "sign-in-expired",
    ]);
    expect(calls).to.have.length(0);
  });

  it("hands out the sign-in in progress again (fails if a page that asks twice invalidates the address the member opened)", async () => {
    const first = await startCodexSignIn(USER);
    const second = await startCodexSignIn(USER);
    const { fetchImpl } = stubFetch(tokens(3600));

    await finishCodexSignIn(
      USER,
      `http://localhost:1455/auth/callback?code=abc&state=${new URL(first.url).searchParams.get("state")}`,
      fetchImpl,
    );

    expect(second.url).to.equal(first.url);
    expect(await memberAiSubscription(USER)).to.include({ provider: "codex" });
  });

  it("starts a new sign-in once the one in progress is about to expire (fails if an address the member cannot finish in time is handed out)", async () => {
    const first = await startCodexSignIn(USER);
    const row = await model().find(USER);
    if (!row) throw new Error("missing row");
    await model().compareAndSet(row, {
      pendingExpiresAt: new Date(Date.now() + MINUTE_MS),
    });

    const second = await startCodexSignIn(USER);

    expect(second.url).to.not.equal(first.url);
  });

  it("refuses a sign-in the token endpoint rejects (fails if the failure links the member)", async () => {
    const { fetchImpl } = stubFetch(() => new Response("{}", { status: 400 }));

    const failed = await refusal(signIn(fetchImpl));

    expect(failed.code).to.equal("exchange-failed");
    expect(await memberAiSubscription(USER)).to.equal(undefined);
  });

  it("keeps a linked credential while a new sign-in is pending, and replaces it once finished (fails if starting a sign-in drops the credential)", async () => {
    await linkClaude(USER, "api-key", fakeClaudeSecret("api-key", "key"));
    await startCodexSignIn(USER);

    expect((await readMemberAiCredential(USER))?.provider).to.equal("claude");

    await signIn(stubFetch(tokens(3600)).fetchImpl);
    expect((await memberAiSubscription(USER))?.provider).to.equal("codex");
    await linkClaude(USER, "api-key", fakeClaudeSecret("api-key", "key"));
    expect((await readMemberAiCredential(USER))?.provider).to.equal("claude");
  });
});

describe("[unit] member AI credentials: Codex sign-ins started at once", () => {
  unlinkAfterEach();

  it("hands two pages that start at once the same address (fails when each stores its own sign-in)", async () => {
    const [first, second] = await Promise.all([
      startCodexSignIn(USER),
      startCodexSignIn(USER),
    ]);

    expect(second.url).to.equal(first.url);
  });
});

describe("[unit] member AI credentials: Codex refresh", () => {
  unlinkAfterEach();

  it("refreshes a Codex token about to expire and stores the new tokens once, even for concurrent readers (fails if the refresh is not persisted or runs twice)", async () => {
    await signIn(stubFetch(tokens(60)).fetchImpl);
    const { fetchImpl, calls } = stubFetch(
      tokens(3600, "refresh-2", "access-2"),
    );

    const [first, second] = await Promise.all([
      readMemberAiCredential(USER, fetchImpl),
      readMemberAiCredential(USER, fetchImpl),
    ]);
    const later = await readMemberAiCredential(USER, stubFetch().fetchImpl);

    expect(first).to.include({ accessToken: "access-2" });
    expect(second).to.deep.equal(first);
    expect(later).to.include({ accessToken: "access-2" });
    expect(calls).to.have.length(1);
    expect(calls[0].contentType).to.equal("application/json");
    expect(JSON.parse(calls[0].body)).to.deep.equal({
      client_id: "app_EMoamEEZ73f0CkXaXp7hrann",
      grant_type: "refresh_token",
      refresh_token: "refresh-1",
      scope: "openid profile email",
    });
  });

  it("uses the tokens another writer stored when it wins the refresh (fails if the loser overwrites them)", async () => {
    await signIn(stubFetch(tokens(60)).fetchImpl);
    const { fetchImpl } = stubFetch(async () => {
      await signIn(
        stubFetch(tokens(3600, "refresh-w", "access-winner")).fetchImpl,
      );
      return tokens(3600, "refresh-l", "access-loser")();
    });

    const credential = await readMemberAiCredential(USER, fetchImpl);

    expect(credential).to.include({ accessToken: "access-winner" });
  });

  it("unlinks the member when the refresh answers 401 (fails if the dead credential is kept or the read throws)", async () => {
    await signIn(stubFetch(tokens(60)).fetchImpl);
    const { fetchImpl } = stubFetch(() => new Response("{}", { status: 401 }));

    expect(await readMemberAiCredential(USER, fetchImpl)).to.equal(undefined);
    expect(await model().find(USER)).to.equal(undefined);
  });

  it("keeps the credential when the refresh fails on a server error while the access token still works (fails if a 500 unlinks the member)", async () => {
    await signIn(stubFetch(tokens(60)).fetchImpl);
    const { fetchImpl } = stubFetch(() => new Response("{}", { status: 500 }));

    expect(await readMemberAiCredential(USER, fetchImpl)).to.include({
      accessToken: "access-1",
    });
    expect((await memberAiSubscription(USER))?.provider).to.equal("codex");
  });
});
