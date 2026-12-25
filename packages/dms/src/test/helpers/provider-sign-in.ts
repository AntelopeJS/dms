import type { AxiosResponse } from "axios";
import { getAuthConfig, type OAuthConfig } from "../../config";
import { deriveOAuthRelaySecret, signOAuthState } from "../../routes/oauth";
import { createClient } from "./http";

const CREDENTIALS = { clientId: "client-id", clientSecret: "client-secret" };

/** The account the stubbed GitHub reports, its address verified. */
export interface GithubAccount {
  id: number;
  email: string;
}

const answersFor = ({ id, email }: GithubAccount) =>
  new Map<string, unknown>([
    [
      "https://github.com/login/oauth/access_token",
      { access_token: "provider-token" },
    ],
    ["https://api.github.com/user", { id, login: "octo" }],
    [
      "https://api.github.com/user/emails",
      [{ email, primary: true, verified: true }],
    ],
  ]);

async function duringStubbedGithub<T>(
  account: GithubAccount,
  action: () => Promise<T>,
): Promise<T> {
  const original = globalThis.fetch;
  const answers = answersFor(account);
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    return answers.has(url)
      ? Response.json(answers.get(url))
      : original(input, init);
  };
  try {
    return await action();
  } finally {
    globalThis.fetch = original;
  }
}

/** Turns GitHub sign-in on for a suite. */
export function useGithubInSuite(options: OAuthConfig = {}): void {
  let previous: OAuthConfig | undefined;
  beforeEach(() => {
    previous = getAuthConfig().oauth;
    getAuthConfig().oauth = { providers: { github: CREDENTIALS }, ...options };
  });
  afterEach(() => {
    getAuthConfig().oauth = previous;
  });
}

/** Comes back from GitHub as `account`, the way the frontend server relays it. */
export function signInWithGithub(
  account: GithubAccount,
  invite?: string,
): Promise<AxiosResponse> {
  const state = signOAuthState("github");
  return duringStubbedGithub(account, () =>
    createClient().post(
      "/api/auth/oauth/github/callback",
      { code: "provider-code", state, state_cookie: state, invite },
      { headers: { "x-dms-oauth-relay": deriveOAuthRelaySecret() } },
    ),
  );
}
