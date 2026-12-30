import { getAuthConfig } from "../../config";
import { takeLoginTry } from "../../utils";

/**
 * Spends `count` sign-in tries of a client address, each on another account,
 * without the password checks a request would run.
 */
export function spendClientTries(ip: string, count: number): void {
  for (let attempt = 0; attempt < count; attempt++) {
    takeLoginTry({ email: `nobody-${ip}-${attempt}@test.local`, ip });
  }
}

export function trustOneProxyInSuite(): void {
  let previousProxies: number | undefined;

  before(() => {
    previousProxies = getAuthConfig().trustedProxies;
    getAuthConfig().trustedProxies = 1;
  });

  after(() => {
    getAuthConfig().trustedProxies = previousProxies;
  });
}
