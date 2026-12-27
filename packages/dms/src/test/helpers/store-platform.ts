import { setTimeout } from "node:timers/promises";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import axios, { type AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { parseAuthBody } from "./auth";
import { parseBody } from "./parse-body";
import type { RecordingNpm } from "./recording-npm";

const POLL_MS = 100;
const HTTP_OK = 200;
const OWNER = { email: "owner@store.test", password: "StorePassw0rd!" };
const LISTING = "/dms/store/listing";

export const INSTALLED = "1.0.0";
export const LATEST = "1.1.0";
export const RANGE = "^1.0.0";

const ListingBody = z.object({
  busy: z.boolean(),
  modules: z.array(z.object({ id: z.string(), error: z.string().optional() })),
});

/** Publishes both releases of each package, `index` as its code, for the store to find. */
export async function publishReleases(
  npm: RecordingNpm,
  packages: readonly string[],
  index: string,
  dependencies: Record<string, string>,
): Promise<void> {
  for (const name of packages) {
    for (const version of [INSTALLED, LATEST]) {
      await npm.publish(
        {
          name,
          version,
          main: "index.js",
          packageManager: "npm@10.0.0",
          dependencies,
        },
        { "index.js": index },
      );
    }
  }
  await npm.answer(
    Object.fromEntries(
      packages.flatMap((name): [string, JsonValue][] => [
        [`${name}@latest`, { version: LATEST, dependencies }],
        [`${name}@${RANGE}`, INSTALLED],
        [`${name}@^${LATEST}`, LATEST],
      ]),
    ),
    0,
  );
}

/** A client signed in as the owner the platform at `baseUrl` is set up with. */
export async function signInStoreOwner(
  baseUrl: string,
  setupToken: string,
): Promise<AxiosInstance> {
  const owner = axios.create({
    baseURL: baseUrl,
    validateStatus: () => true,
    headers: { "x-antelopejs-namespace": "default" },
  });
  const registered = await owner.post("/api/onboarding/register", {
    ...OWNER,
    firstName: "Store",
    lastName: "Owner",
    setupToken,
  });
  expect(registered.status, JSON.stringify(registered.data)).to.equal(HTTP_OK);
  const session = parseAuthBody(await owner.post("/api/auth/login", OWNER));
  owner.defaults.headers.common.Authorization = `Bearer ${session.access_token}`;
  return owner;
}

/** Runs one store operation to its end, and answers the error its tile then shows. */
export async function runStoreOperation(
  owner: AxiosInstance,
  kind: string,
  id: string,
): Promise<string | undefined> {
  const accepted = await owner.post(`/dms/store/${kind}`, { id });
  expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);
  for (;;) {
    const listing = parseBody(ListingBody, await owner.get(LISTING));
    if (!listing.busy) {
      return listing.modules.find((module) => module.id === id)?.error;
    }
    await setTimeout(POLL_MS);
  }
}
