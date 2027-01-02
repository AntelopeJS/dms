import { createHash, timingSafeEqual } from "node:crypto";

/** The environment variable that holds the secret the development Studio presents to its staging to fetch the comments. */
export const STUDIO_TOKEN_ENV = "DMS_STUDIO_TOKEN";

/** The shortest secret taken: 32 characters are out of reach of a guess. */
export const MIN_TOKEN_LENGTH = 32;

/**
 * The secret `DMS_STUDIO_TOKEN` holds, shared by the development Studio and
 * its staging, or undefined when unset. It is read from the environment
 * alone, never from the configuration, so no commit and no build holds it.
 *
 * @throws When the value is shorter than 32 characters, which anyone could guess
 */
export function studioToken(): string | undefined {
  const value = process.env[STUDIO_TOKEN_ENV]?.trim();
  if (!value) return undefined;
  if (value.length < MIN_TOKEN_LENGTH) {
    throw new Error(
      `[DMS] ${STUDIO_TOKEN_ENV} must be at least ${MIN_TOKEN_LENGTH} characters: it is the only proof that a fetch of the staging's comments comes from the development Studio.`,
    );
  }
  return value;
}

const digestOf = (text: string) => createHash("sha256").update(text).digest();

/** Whether `presented` is `token`, compared in a time that tells nothing of how much of it matched. */
export function isStudioToken(
  presented: string | undefined,
  token: string,
): boolean {
  return (
    presented !== undefined &&
    timingSafeEqual(digestOf(presented), digestOf(token))
  );
}
