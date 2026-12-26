import { createHmac, randomBytes } from "node:crypto";

const SECRET_BYTES = 32;
const SECRET_NAMES = [
  "AUTH_JWT_SECRET",
  "DMS_BOOTSTRAP_SECRET",
  "DMS_HTML_RENDER_SECRET",
  "DMS_SESSION_SECRET",
  "DMS_SETUP_TOKEN",
];

/**
 * The secrets of a run: a random value each, and the one the frontend server
 * presents to finish a provider sign-in or a session handoff, which the DMS
 * derives from its `jwtSecret`.
 *
 * @returns {Record<string, string>}
 */
export function newSecrets() {
  const jwtSecret = randomBytes(SECRET_BYTES).toString("hex");
  return {
    ...Object.fromEntries(
      SECRET_NAMES.map((name) => [
        name,
        randomBytes(SECRET_BYTES).toString("hex"),
      ]),
    ),
    DMS_JWT_SECRET: jwtSecret,
    DMS_OAUTH_RELAY_SECRET: createHmac("sha256", jwtSecret)
      .update("oauth-relay")
      .digest("hex"),
  };
}
