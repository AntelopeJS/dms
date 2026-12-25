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
