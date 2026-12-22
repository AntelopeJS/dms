import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import {
  ImplementInterface,
  RunWithResponsibleModule,
} from "@antelopejs/interface-core";
import { internal } from "@antelopejs/interface-event-store";
import { DEFAULT_TENANT_ID } from "../dist/constants.js";
import { Hook, RegisterHook, UnregisterHook } from "../dist/hooks.js";
import { assertUserDataContract } from "../dist/user-data-contract.js";

/** @typedef {import("../dist/user-data-contract.js").UserDataSubject} Subject */
/** @typedef {import("@antelopejs/interface-event-store").EventPartition} Partition */
/** @typedef {import("@antelopejs/interface-event-store").StoredEvent} StoredEvent */

/** How late the store of these tests makes an event readable: "within a few seconds". */
const READABLE_AFTER_MS = 4_000;
const TICK_MS = 100;

/** @type {Array<() => void>} */
let releases = [];

/** @type {import("@antelopejs/interface-event-store").EventStreamDefinition[]} */
let streams = [];

/** @type {Array<{ partition: Partition; event: StoredEvent; readableAt: number }>} */
let events = [];

afterEach(() => {
  for (const release of releases) release();
  releases = [];
  streams = [];
  events = [];
});

/**
 * @param {(payload: import("../dist/hooks.js").UserDeletedHookPayload) => unknown} handler
 */
function onUserDeleted(handler) {
  RegisterHook(Hook.USER_DELETED, handler);
  releases.push(() => UnregisterHook(Hook.USER_DELETED, handler));
}

/** @param {Partition} partition */
const readableEvents = ({ stream, tenantId }) =>
  events.filter(
    ({ partition, readableAt }) =>
      partition.stream === stream &&
      partition.tenantId === tenantId &&
      readableAt <= Date.now(),
  );

const unused = async () => assert.fail("the check only reads");

/** Attaches an event store in memory that holds no stream until a test declares one. */
function attachEventStore() {
  ImplementInterface(
    { internal },
    {
      internal: {
        streams: { register: () => {}, unregister: () => {} },
        listStreams: async () => streams,
        listTenants: async (stream) => [
          ...new Set(
            events.flatMap(({ partition: { stream: name, tenantId } }) =>
              name === stream && tenantId !== undefined ? [tenantId] : [],
            ),
          ),
        ],
        read: async (selection, { offset, limit }) =>
          readableEvents(selection)
            .slice(offset, offset + limit)
            .map(({ event }) => structuredClone(event)),
        readKeptRows: async () => [],
        append: unused,
        count: unused,
        aggregate: unused,
        purge: unused,
        rewrite: unused,
        expireEvents: unused,
        readRollup: unused,
        writeKeptRows: unused,
        purgeKeptRows: unused,
      },
    },
  );
}

/**
 * A stream of members. `log` appends an event that names one, and `erase`
 * rewrites the events readable by then, as the contract of `rewrite` allows.
 *
 * @param {string} name
 * @param {"workspace" | "project"} scope
 */
function memberStream(name, scope = "workspace") {
  streams.push({
    name,
    scope,
    timeField: "at",
    fields: {
      at: { type: "date", filterable: true },
      member: { type: "string", filterable: true },
    },
    retention: "forever",
  });
  return {
    /**
     * @param {string} member
     * @param {string} tenantId
     */
    log: (member, tenantId = DEFAULT_TENANT_ID) => {
      events.push({
        partition:
          scope === "project" ? { stream: name } : { stream: name, tenantId },
        event: { _id: `event-${events.length}`, at: new Date(), member },
        readableAt: Date.now() + READABLE_AFTER_MS,
      });
    },
    /** @param {string} member */
    erase: (member) => {
      for (const { partition, event, readableAt } of events) {
        if (partition.stream !== name || readableAt > Date.now()) continue;
        if (event.member === member) event.member = "erased";
      }
    },
  };
}

/**
 * Runs `check` on a clock that moves by itself, and gives the message it fails
 * with and how long it waited.
 *
 * @param {() => Promise<void>} check
 */
async function onFastClock(check) {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try {
    let isSettled = false;
    const failure = check()
      .then(
        () => "",
        (/** @type {unknown} */ error) =>
          error instanceof Error ? error.message : "",
      )
      .finally(() => {
        isSettled = true;
      });
    while (!isSettled) {
      await nextTurn();
      mock.timers.tick(TICK_MS);
    }
    return { failure: await failure, waitedMs: Date.now() };
  } finally {
    mock.timers.reset();
  }
}

attachEventStore();

await test("names the field of an event that becomes readable seconds after its append, in a workspace the user is not deleted from; fails an implementation that reads at once or reads the user's workspaces only", async () => {
  const visits = memberStream("visits");
  const { failure } = await onFastClock(() =>
    assertUserDataContract({
      userData: "erased",
      tables: [],
      /** @param {Subject} subject */
      store: async ({ userId }) => visits.log(userId, "other-workspace"),
    }),
  );
  assert.equal(
    failure,
    "User data contract failed:\n- event stream visits.member still names the deleted user after USER_DELETED",
  );
});

await test("passes a module that rewrites its readable events; fails an implementation that fires USER_DELETED before the stored events are readable", async () => {
  const visits = memberStream("visits");
  onUserDeleted(({ userId }) => visits.erase(userId));
  const { failure } = await onFastClock(() =>
    assertUserDataContract({
      userData: "erased",
      tables: [],
      /** @param {Subject} subject */
      store: async ({ userId }) => visits.log(userId),
    }),
  );
  assert.equal(failure, "");
});

await test("names an event a USER_DELETED handler appends; fails an implementation that reads the streams as soon as the handlers ran", async () => {
  const visits = memberStream("visits");
  const farewells = memberStream("farewells", "project");
  onUserDeleted(({ userId, email }) => {
    visits.erase(userId);
    farewells.log(email);
  });
  const { failure } = await onFastClock(() =>
    assertUserDataContract({
      userData: "erased",
      tables: [],
      /** @param {Subject} subject */
      store: async ({ userId }) => visits.log(userId),
    }),
  );
  assert.equal(
    failure,
    "User data contract failed:\n- event stream farewells.member still names the deleted user after USER_DELETED",
  );
});

await test("finds the last of 2,500 events; fails an implementation that reads one page", async () => {
  const visits = memberStream("visits");
  const { failure } = await onFastClock(() =>
    assertUserDataContract({
      userData: "erased",
      tables: [],
      /** @param {Subject} subject */
      store: async ({ userId }) => {
        for (let count = 1; count < 2_500; count++) visits.log("someone-else");
        visits.log(userId);
      },
    }),
  );
  assert.match(failure, /event stream visits\.member still names/);
});

await test("checks a module that does not depend on the event store without a wait, and does not blame it for what another module logs and erases; fails an implementation that makes every module wait or judges its store by another module's stream", async () => {
  const visits = memberStream("visits");
  onUserDeleted(({ userId }) => {
    for (const each of events) each.readableAt = 0;
    visits.erase(userId);
  });
  const { failure, waitedMs } = await onFastClock(() =>
    RunWithResponsibleModule("tables-only", () =>
      assertUserDataContract({
        userData: "none",
        tables: [],
        /** @param {Subject} subject */
        store: async ({ userId }) => {
          visits.log(userId);
          for (const each of events) each.readableAt = 0;
        },
      }),
    ),
  );
  assert.equal(failure, "");
  assert.ok(waitedMs < READABLE_AFTER_MS, `waited ${waitedMs} ms`);
});
