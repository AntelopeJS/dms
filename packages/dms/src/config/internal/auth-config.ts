export interface OAuthProviderCredentials {
  clientId: string;
  clientSecret: string;
  /**
   * Overrides the provider's default scopes. Only widen them when the instance
   * genuinely needs more than an identity.
   */
  scopes?: string[];
}

export interface OAuthConfig {
  /**
   * Credentials per provider id. A provider without credentials stays
   * disabled and is never offered on the auth screens.
   */
  providers?: Partial<Record<string, OAuthProviderCredentials>>;
  /**
   * Allows an unknown provider identity to create a user. Off by default:
   * instances where registration is invite-only must opt in before OAuth
   * becomes a signup entry point.
   */
  allowAccountCreation?: boolean;
  /**
   * Binds a provider identity to the existing account carrying the same
   * e-mail, provided the provider marks it verified and the local account is
   * validated. Turn off to require linking from an already authenticated
   * session.
   */
  linkByVerifiedEmail?: boolean;
  /**
   * Asks for a code from the account before {@link linkByVerifiedEmail} binds
   * a provider identity to it for the first time: of its second factor, or
   * else one emailed to its address. Turn off only when the instance sends no
   * email. Defaults to `true`.
   */
  confirmLinkByCode?: boolean;
  /**
   * Public origin the provider redirects back to. Defaults to `clientBaseUrl`;
   * set it when the browser-facing origin differs from the configured one.
   */
  callbackBaseUrl?: string;
}

/** Where the "New sign-in" alert reads the country a sign-in came from. */
export interface SignInCountryConfig {
  /**
   * Request header the reverse proxy fills with the client's ISO 3166-1
   * alpha-2 country code. Defaults to `CF-IPCountry`, the header Cloudflare
   * sets, when no `database` is configured; `false` stops reading one. Any
   * caller can write a header, so the proxy must overwrite it on every request.
   * Wins over the database lookup.
   */
  header?: string | false;
  /**
   * Path of a MaxMind-format country database (`.mmdb`), supplied by the
   * operator, the client address is looked up in when the header gives
   * nothing. Unset by default: the package ships no database.
   */
  database?: string;
}

export interface AuthConfig {
  /**
   * Signs the tokens of every session. A production start is refused when it
   * is empty or `dev`. A new value signs everyone out and changes the OAuth
   * relay secret.
   */
  jwtSecret: string;
  emailValidationTokenLifetime: number;
  passwordRecoverTokenLifetime: number;
  accessTokenLifetime: number;
  refreshTokenLifetime: number;
  userSensitiveKeys: string[];
  mustValidateEmail: boolean;
  /**
   * How many seconds an instance keeps who a token belongs to and what they
   * may do, instead of reading the session, the member and the roles on each
   * request. A sign-out or a lost permission that goes through the instance
   * counts there at once, and on the other instances up to that much later.
   * So does a permissions resolver that changes its answer. Defaults to `0`:
   * every request reads them.
   *
   * @experimental
   */
  keepsAccessFor?: number;
  /**
   * People who already have an account accept an invitation by signing in from
   * its link, instead of joining the workspace as soon as they are invited.
   * The link of an invitation that was not emailed then opens no new account.
   * Defaults to `false`.
   */
  requireInviteAcceptance?: boolean;
  /**
   * Invitation emails one person may send within an hour from the members and
   * invitations pages, all workspaces together. Counted per instance.
   * Defaults to 500; `Infinity` removes the limit.
   */
  inviteEmailsPerHour?: number;
  oauth?: OAuthConfig;
  /**
   * Number of reverse proxies in front of the DMS API that append to
   * `x-forwarded-for`; the address recorded on a session (Settings › Security,
   * sign-in notices) is the one the outermost of them saw. `0`, the default,
   * records the socket peer and ignores the header, which any caller can
   * write.
   *
   * Count the frontend server and each proxy between it and the API, not the
   * proxies in front of the frontend server: it counts those in its
   * `DMS_TRUSTED_PROXY_HOPS` and sends the client's address alone. Only
   * requests that come through the frontend server may reach the API. Too low
   * records a proxy address; too high trusts a client-supplied entry. Any
   * value but a whole number of 0 or more counts as `0`, a text included.
   */
  trustedProxies?: number;
  /**
   * Header the hosting platform overwrites on every request with the client's
   * address, such as `X-Client-IP` on AntelopeJS Cloud. When set, it gives the
   * client address and `trustedProxies` is not used: a request without a
   * valid address in it falls back to the socket peer. Set it only when the
   * platform guarantees that nothing but its gateway and the frontend server
   * reaches the API, since any other caller could write the header.
   */
  clientIpHeader?: string;
  /**
   * The country of a sign-in joins its device in the "New sign-in" check: the
   * same browser and system signing in from another country is a new sign-in.
   * Without a country (no header, no database entry for the address), the
   * device alone decides.
   */
  signInCountry?: SignInCountryConfig;
}
