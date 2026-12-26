import type { DmsServerEvent } from "#dms/server";
import { isString } from "../../dms-core/app/utils/type-check";

const KNOWN_DEVICE = "dms_known_device";
const KNOWN_DEVICE_PATH = "/auth";
const KNOWN_DEVICE_LIFETIME_S = 180 * 24 * 60 * 60;
/** The accounts one browser stays known to: the last ones it signed in to. */
const MAX_DEVICE_TOKENS = 5;

function isTokenList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

/**
 * The tokens that mark this browser as a device its accounts know. The backend
 * counts a sign-in that carries one apart from the tries of strangers.
 */
export function deviceTokens(event: DmsServerEvent): string[] {
  return event.cookies.readSealed(KNOWN_DEVICE, isTokenList) ?? [];
}

/** Keeps the token a sign-in or a password reset answered, if it did. */
export function rememberDevice(
  event: DmsServerEvent,
  token: string | undefined,
): void {
  if (token === undefined) return;
  event.cookies.writeSealed(
    KNOWN_DEVICE,
    [token, ...deviceTokens(event)].slice(0, MAX_DEVICE_TOKENS),
    { maxAge: KNOWN_DEVICE_LIFETIME_S, path: KNOWN_DEVICE_PATH },
  );
}
