import { isString } from "../../dms-core/app/utils/type-check";

export interface TwoFactorHandoff {
  kind: "2fa";
  token: string;
  methods: string[];
  /** Name of the provider the code links to an account that predates it. */
  linkProvider?: string;
}

export interface NoWorkspaceHandoff {
  kind: "no-workspace";
  token: string;
  provider: string;
}

export interface NoHandoff {
  kind: "none";
}

/**
 * Short-lived credential hand-over between the OAuth callback and the
 * completion page. The tokens ride an httpOnly one-shot cookie instead of a
 * redirect's `Location:` header, so they never reach the access logs of
 * whatever sits in front of the app; the completion page then navigates
 * client-side, matching the exposure of the password login path.
 *
 * Shared between the server routes that write the handoff and the completion
 * page that consumes it, so the contract cannot drift silently.
 */
export type OAuthHandoff = TwoFactorHandoff | NoWorkspaceHandoff | NoHandoff;

const READING_ORIGIN = "http://site.invalid";

/**
 * `value` when it is a path of this site, read as the browser reads it, else
 * an empty string: the destination of a sign-in comes from the query of a
 * public page, and must stay on the dashboard. Shared so the sign-in page, the
 * server routes and the completion page apply the same rule.
 */
export function sanitizeRedirectPath(
  value: Parameters<typeof isString>[0],
): string {
  if (!isString(value) || !value.startsWith("/")) return "";
  return URL.canParse(value, READING_ORIGIN) &&
    new URL(value, READING_ORIGIN).origin === READING_ORIGIN
    ? value
    : "";
}
