import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import type { AxiosResponse } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  OBSERVED_LEDGER_TABLE,
  OBSERVED_NOTES_ROUTE,
  OBSERVED_NOTES_TABLE,
} from "../attachment-host/observed-notes";
import {
  auditEventsOfTable,
  auditEventsOfTenant,
  waitForAuditEvents,
} from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";

const HTTP_OK = 200;
const SETTLE_MS = 300;

const Created = z.object({ id: z.string() });

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

async function trailIds(): Promise<string[]> {
  const events = await auditEventsOfTenant(DEFAULT_TENANT_ID);
  return events.map(({ id }) => id);
}

interface Caller {
  name: string;
  post: () => Promise<AxiosResponse<unknown>>;
}

describe("[integration] a table a module excluded from the audit trail", () => {
  let ownerToken = "";

  before(async () => {
    await resetDatabase();
    ownerToken = (await registerUser({ owner: true, name: "Owner" }))
      .accessToken;
  });

  const callers: Caller[] = [
    {
      name: "a member's request",
      post: () =>
        authorizedClient(ownerToken).post(`${OBSERVED_NOTES_ROUTE}/ledgered`),
    },
    {
      name: "a runAsCron job",
      post: () => createClient().post(`${OBSERVED_NOTES_ROUTE}/ledgered-cron`),
    },
    {
      name: "a runAsAutomation step",
      post: () =>
        createClient().post(`${OBSERVED_NOTES_ROUTE}/ledgered-automation`, {
          procedureId: "ledger-sync",
          runId: "ledger-sync-run-1",
        }),
    },
  ];

  for (const caller of callers) {
    it(`records ${caller.name}'s write to an audited table and nothing for its write to the excluded one`, async () => {
      const recorded = new Set(await trailIds());
      const response = await caller.post();
      expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
      const { id } = Created.parse(response.data);

      await waitForAuditEvents(OBSERVED_NOTES_TABLE, id, 1);
      await settle();

      expect(
        await auditEventsOfTable(OBSERVED_LEDGER_TABLE),
        "an observer that records a table its module excluded",
      ).to.deep.equal([]);
      const added = (await auditEventsOfTenant(DEFAULT_TENANT_ID)).filter(
        ({ id }) => !recorded.has(id),
      );
      expect(
        added.map(({ table }) => table),
        "an observer that records what an event store writes",
      ).to.deep.equal([OBSERVED_NOTES_TABLE]);
    });
  }
});
