import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import {
  ImplementInterface,
  RunWithResponsibleModule,
} from "@antelopejs/interface-core";
import { internal } from "@antelopejs/interface-event-store";
import { DEFAULT_TENANT_ID } from "../dist/constants.js";
import {
  Hook,
  RegisterHook,
  RegisterTenantDataExportContributor,
  UnregisterHook,
} from "../dist/hooks.js";
import { assertUserDataContract } from "../dist/user-data-contract.js";

/** @typedef {import("../dist/user-data-contract.js").UserDataSubject} Subject */
/** @typedef {import("@antelopejs/interface-event-store").EventPartition} Partition */
/** @typedef {import("@antelopejs/interface-event-store").StoredEvent} StoredEvent */

const READABLE_AFTER_MS = 4_000;
const TICK_MS = 100;
const LARGEST_PAGE = 2_000;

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

/**
 * @param {import("../dist/hooks.js").HookHandler<Hook.TENANT_DATA_EXPORT>} handler
 */
function onTenantExport(handler) {
  RegisterTenantDataExportContributor("member-logs", handler);
  releases.push(() => UnregisterHook(Hook.TENANT_DATA_EXPORT, handler));
}

/** @param {string} stream */
function exportStream(stream) {
  onTenantExport(async (tenantId, archive) => {
    const exported = readableEvents({ stream, tenantId });
    await archive.addJson(
      `${stream}.json`,
      exported.map(({ event }) => event._id),
    );
  });
}

const unused = async () => assert.fail("the check only reads");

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
        read: async (selection, { after, offset, limit }) => {
          assert.ok(limit <= LARGEST_PAGE, `a page of ${limit} events`);
          const readable = readableEvents(selection).map(({ event }) => event);
          const seen = readable.findIndex(
            ({ _id, at }) =>
              _id === after?.id && Number(at) === Number(after.time),
          );
          assert.equal(seen === -1, after === undefined, "an unknown cursor");
          const start = seen + 1 + offset;
          return structuredClone(readable.slice(start, start + limit));
        },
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

/** @param {() => Promise<void>} check */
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

await test("passes a module that rewrites its readable events and exports them; fails an implementation that fires USER_DELETED or the export before the stored events are readable", async () => {
  const visits = memberStream("visits");
  exportStream("visits");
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
  exportStream("visits");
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

await test("finds the last of 2,500 events; fails an implementation that reads one page, or asks for the whole stream in one", async () => {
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

await test("names each stream with events the tenant export leaves out, and counts them; fails an implementation that looks for table rows only, or takes one exported event for the whole stream", async () => {
  const visits = memberStream("visits");
  const logins = memberStream("logins");
  const searches = memberStream("searches");
  exportStream("logins");
  onTenantExport(async (tenantId) => ({
    moduleId: "member-logs",
    data: readableEvents({ stream: "searches", tenantId })[0].event._id,
  }));
  const { failure } = await onFastClock(() =>
    assertUserDataContract({
      userData: "none",
      tables: [],
      store: async () => {
        for (const { log } of [visits, logins, searches, searches, searches]) {
          log("someone-else");
        }
      },
    }),
  );
  assert.equal(
    failure,
    [
      "User data contract failed:",
      "- event stream visits has 1 of its 1 events of tenant default missing from the tenant export, such as event-0",
      "- event stream searches has 2 of its 3 events of tenant default missing from the tenant export, such as event-3",
    ].join("\n"),
  );
});

await test("requires in the export neither a stream of unexportedStreams, a project stream, another workspace's event, nor an event written while the export runs; fails an implementation that looks for every event it can read", async () => {
  const visits = memberStream("visits");
  const counts = memberStream("counts");
  const deployments = memberStream("deployments", "project");
  exportStream("visits");
  onTenantExport(async () => {
    visits.log("someone-else");
    for (const each of events) each.readableAt = 0;
  });
  const { failure } = await onFastClock(() =>
    assertUserDataContract({
      userData: "none",
      tables: [],
      unexportedStreams: ["counts"],
      store: async () => {
        visits.log("someone-else");
        visits.log("someone-else", "other-workspace");
        counts.log("someone-else");
        deployments.log("someone-else");
      },
    }),
  );
  assert.equal(failure, "");
});

await test("checks a module that does not depend on the event store without a wait, and does not blame it for what another module logs, erases and leaves out of the export; fails an implementation that makes every module wait or judges its store by another module's stream", async () => {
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
