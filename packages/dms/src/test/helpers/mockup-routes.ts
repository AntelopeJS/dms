import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  closeMockupStreams,
  createMockupEngine,
  type DesignOperations,
  type LivePages,
  type MockupEngine,
  MockupStore,
  PresenceBoard,
  mockupNameSchema,
  type PresenceClock,
  registerMockupRoutes,
  withSpecLock,
} from "../../mockup";
import { authorizedClient, registerUser } from "./auth";

/** Where the mockup routes live. */
export const MOCKUP_API = "/api/mockup";

/** What a suite gets from {@link serveMockupRoutes} once its `before` hook ran. */
export interface ServedMockups {
  /** The project folder: the spec is `mockups/desk/spec.json` in it. */
  dir: string;
  engine: MockupEngine;
  /** A client signed in as the platform owner, the one caller the routes serve. */
  owner: AxiosInstance;
  ownerToken: string;
  ownerId: string;
}

function mockupRouteIds(): number[] {
  return getRegisteredRoutes()
    .filter((route) => route.location.startsWith(MOCKUP_API))
    .map((route) => Number(route.id));
}

/** What {@link serveMockupRoutesWith} serves the routes with. */
export interface ServeOptions {
  /** The text of the spec of the mockup `desk`. */
  spec: string;
  /** Replaces the time the viewers' locks run out by. */
  clock?: PresenceClock;
  /** Replaces the live pages a conversion reads. */
  pages?: LivePages;
  /** Replaces the builder's design operations. */
  design?: DesignOperations;
  /** Reads `pages` as the build, as the store does while the builder is on, so opening a mockup adds them. */
  readsBuild?: boolean;
  /** Replaces the version the card images are stamped with and judged by. */
  dmsVersion?: () => string;
}

/**
 * Serves `spec` as the mockup `desk` through `/api/mockup` routes registered
 * for the enclosing suite, signs a platform owner up, and removes the routes
 * and the files after the suite. `clock` replaces the time the viewers' locks
 * run out by, `pages` the live pages a conversion reads, and `design` the
 * builder's design operations. With `readsBuild`, the store reads `pages`
 * as the build, as it does while the builder is on, so opening a mockup
 * adds them.
 */
export function serveMockupRoutes(
  spec: string,
  clock?: PresenceClock,
  pages?: LivePages,
  design?: DesignOperations,
  readsBuild = false,
): () => ServedMockups {
  return serveMockupRoutesWith({ spec, clock, pages, design, readsBuild });
}

/** {@link serveMockupRoutes} with its options named, and the DMS version a test sets. */
export function serveMockupRoutesWith({
  spec,
  clock,
  pages,
  design,
  readsBuild = false,
  dmsVersion,
}: ServeOptions): () => ServedMockups {
  let served: ServedMockups | undefined;

  before(async () => {
    expect(mockupRouteIds()).to.deep.equal([]);
    const { accessToken: ownerToken, userId: ownerId } = await registerUser({
      owner: true,
    });
    const dir = await mkdtemp(join(tmpdir(), "dms-mockup-routes-"));
    await mkdir(join(dir, "mockups", "desk"), { recursive: true });
    await writeFile(join(dir, "mockups", "desk", "spec.json"), spec);
    const store = new MockupStore(
      join(dir, "mockups"),
      readsBuild ? pages : undefined,
    );
    const engine = createMockupEngine(
      store,
      new PresenceBoard(store, clock),
      pages,
      design,
      { dmsVersion },
    );
    registerMockupRoutes(engine);
    served = {
      dir,
      engine,
      owner: authorizedClient(ownerToken),
      ownerToken,
      ownerId,
    };
  });

  after(async () => {
    mockupRouteIds().forEach(UnregisterRoute);
    if (!served) return;
    closeMockupStreams(served.engine);
    served.engine.store.close();
    await withSpecLock(
      join(served.dir, "mockups"),
      mockupNameSchema.parse("desk"),
      async () => {},
    );
    await rm(served.dir, { recursive: true, force: true });
  });

  return () => {
    if (!served) throw new Error("The suite's before hook has not run yet");
    return served;
  };
}
