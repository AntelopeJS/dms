import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { LifecycleHolderModel } from "@antelopejs/interface-dms/db/internal/lifecycleHolder.model";
import { TenantLifecycleModel } from "@antelopejs/interface-dms/db/internal/tenantLifecycle.model";
import {
  observeTenantLifecycle,
  retireStoppedTenantLifecycleAttempts,
  runTenantLifecycleOperation,
} from "@antelopejs/interface-dms/tenant-lifecycle";
import { resetDatabase } from "../helpers/db";
import { TENANT } from "../helpers/tenant-lifecycle-fixtures";

const RENEW_EVERY_MS = 100;
const STALE_AFTER_MS = 1000;
const LONGER_THAN_A_TEST_MS = 60_000;
const AT_ONCE_MS = 1000;

async function renew(
  server: string,
  staleAfterMs = STALE_AFTER_MS,
): Promise<void> {
  await GetModel(LifecycleHolderModel)
    .table.insert(
      { _id: server, revision: randomUUID(), staleAfterMs },
      { conflict: "replace" },
    )
    .run();
}

async function admitAs(server: string): Promise<string> {
  const attemptId = `${server}:${randomUUID()}`;
  await GetModel(TenantLifecycleModel, TENANT).admit(TENANT, attemptId);
  return attemptId;
}

async function openAdmissions(): Promise<string[]> {
  return (await observeTenantLifecycle(TENANT)).activeAttemptIds;
}

async function assertOpen(): Promise<void> {
  const { closed, barrierId } = await observeTenantLifecycle(TENANT);
  assert.deepEqual({ closed, barrierId }, { closed: false, barrierId: null });
}

describe("Tenant lifecycle admissions of stopped servers (MongoDB adapter)", () => {
  let renewal: NodeJS.Timeout | undefined;
  let endOwnWrite: () => void;
  let ownWrite: Promise<void> | undefined;

  beforeEach(resetDatabase);

  afterEach(async () => {
    clearInterval(renewal);
    endOwnWrite?.();
    await ownWrite;
    ownWrite = undefined;
  });

  async function keepRunning(server: string): Promise<void> {
    await renew(server);
    renewal = setInterval(() => {
      renew(server).catch(() => undefined);
    }, RENEW_EVERY_MS);
  }

  async function writeUntilTestEnds(): Promise<void> {
    const admitted = Promise.withResolvers<void>();
    const end = Promise.withResolvers<void>();
    endOwnWrite = end.resolve;
    ownWrite = runTenantLifecycleOperation(TENANT, () => {
      admitted.resolve();
      return end.promise;
    });
    await admitted.promise;
  }

  it("retires those of a stopped server and leaves every other (fails when one that stays keeps them, or when a server with no row counts as stopped)", async () => {
    await renew("stopped");
    await keepRunning("running");
    await writeUntilTestEnds();
    await admitAs("running");
    await admitAs("no-row");
    await GetModel(TenantLifecycleModel, TENANT).admit(TENANT, "names-none");
    const kept = await openAdmissions();
    await admitAs("stopped");
    await admitAs("stopped");

    await retireStoppedTenantLifecycleAttempts(TENANT);

    assert.deepEqual(await openAdmissions(), kept);
  });

  it("leaves the workspace open, and an admission taken meanwhile (fails when it closes or pauses admission, or looks at later admissions)", async () => {
    await renew("stopped");
    await admitAs("stopped");
    await assertOpen();

    const retired = retireStoppedTenantLifecycleAttempts(TENANT);
    await delay(STALE_AFTER_MS / 2);
    const late = await admitAs("stopped");
    assert.equal(
      await runTenantLifecycleOperation(TENANT, async () => "written"),
      "written",
    );
    await assertOpen();
    assert.equal((await openAdmissions()).length, 2);
    await retired;

    assert.deepEqual(await openAdmissions(), [late]);
    await assertOpen();
  });

  it("resolves at once when no other server holds one (fails when it waits on its own process)", async () => {
    await GetModel(LifecycleHolderModel).renew(LONGER_THAN_A_TEST_MS);
    await writeUntilTestEnds();
    const startedAt = performance.now();

    await retireStoppedTenantLifecycleAttempts(TENANT);

    assert.ok(performance.now() - startedAt < AT_ONCE_MS);
    assert.equal((await openAdmissions()).length, 1);
  });

  it("stops waiting once the admission is released (fails when it waits for the lease)", async () => {
    await renew("writing", LONGER_THAN_A_TEST_MS);
    const attemptId = await admitAs("writing");

    const retired = retireStoppedTenantLifecycleAttempts(TENANT);
    await delay(RENEW_EVERY_MS);
    await GetModel(TenantLifecycleModel, TENANT).finish(TENANT, attemptId);
    await retired;

    assert.deepEqual(await openAdmissions(), []);
  });

  it("leaves that of a running server when reads are slow (fails when the time a read takes counts as silence)", async () => {
    await renew("running");
    const attemptId = await admitAs("running");
    const model = GetModel(LifecycleHolderModel);
    const read = model.get.bind(model);
    let reads = 0;
    model.get = async (...args) => {
      reads++;
      if (reads === 1) {
        await delay(STALE_AFTER_MS);
        await renew("running");
      }
      const row = await read(...args);
      if (reads === 2) {
        await renew("running");
        await delay(STALE_AFTER_MS);
      }
      return row;
    };

    try {
      await retireStoppedTenantLifecycleAttempts(TENANT);
    } finally {
      model.get = read;
    }

    assert.deepEqual(await openAdmissions(), [attemptId]);
  });
});
