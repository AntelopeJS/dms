import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  BY_CODE_LOCATION,
  BY_REF_LOCATION,
  LOCKED_STATUS,
  OPEN_STATUS,
  ROW_KEY_TICKETS_TABLE,
  RowKeyTicketModel,
} from "../attachment-host/row-id-key";
import { authorizedClient, registerUser } from "../helpers/auth";
import { auditEventsOf, waitForAuditEvents } from "../helpers/audit-events";
import { resetDatabase } from "../helpers/db";

const HTTP_OK = 200;
const SETTLE_MS = 200;

const tickets = () => GetModel(RowKeyTicketModel);

/** Inserts a ticket and answers its primary key. */
async function insertTicket(ticket: {
  _id?: string;
  code: string;
  status: string;
  note?: string;
  isArchived?: boolean;
}): Promise<string> {
  const [key] = await tickets().insert(ticket);
  return key;
}

/**
 * Inserts the open ticket whose `code` is `code`, which a request at the row id
 * key names, and an open decoy whose primary key is `code`, both archived or
 * not, as a delete in archive mode only takes archived rows.
 *
 * @returns The primary key of the first.
 */
async function ticketAndDecoy(
  code: string,
  isArchived: boolean,
): Promise<string> {
  await insertTicket({
    _id: code,
    code: `${code}-decoy`,
    status: OPEN_STATUS,
    isArchived,
  });
  return insertTicket({ code, status: OPEN_STATUS, isArchived });
}

const storedTicket = (key: string) => tickets().get(key);

describe("[integration] a table view whose row id key is not the primary key", () => {
  let owner: AxiosInstance;

  async function expectOk(request: Promise<{ status: number; data: unknown }>) {
    const response = await request;
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  }

  before(async () => {
    await resetDatabase();
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
  });

  it("deletes the row its row rules judged, not the locked row whose primary key is the id (fails when the delete reads the primary key)", async () => {
    await insertTicket({
      _id: "D-1",
      code: "D-other",
      status: LOCKED_STATUS,
      isArchived: true,
    });
    const judged = await insertTicket({
      code: "D-1",
      status: OPEN_STATUS,
      isArchived: true,
    });

    await expectOk(owner.delete(`${BY_CODE_LOCATION}/delete?id=D-1`));

    expect(await storedTicket(judged)).to.equal(undefined);
    expect((await storedTicket("D-1"))?.status).to.equal(LOCKED_STATUS);
  });

  it("deletes at the column the row id key is stored in, under its row rules, and audits the deleted row (fails when they read the field name)", async () => {
    const free = await ticketAndDecoy("R-1", true);
    const locked = await insertTicket({
      code: "R-2",
      status: LOCKED_STATUS,
      isArchived: true,
    });

    await expectOk(owner.delete(`${BY_REF_LOCATION}/delete?id=R-1&id=R-2`));

    expect(await storedTicket(free)).to.equal(undefined);
    expect(await storedTicket(locked)).to.not.equal(undefined);
    expect(await storedTicket("R-1")).to.not.equal(undefined);
    const [removal] = await waitForAuditEvents(ROW_KEY_TICKETS_TABLE, "R-1", 1);
    expect(removal.action).to.equal("delete");
    expect(removal.before).to.deep.equal({ status: OPEN_STATUS });
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    expect(await auditEventsOf(ROW_KEY_TICKETS_TABLE, "R-2")).to.deep.equal([]);
  });

  it("archives at the column the row id key is stored in, under its row rules (fails when they read the field name)", async () => {
    const free = await ticketAndDecoy("A-1", false);
    const locked = await insertTicket({ code: "A-2", status: LOCKED_STATUS });

    await expectOk(owner.put(`${BY_REF_LOCATION}/archive?ids=A-1&ids=A-2`));

    expect((await storedTicket(free))?.isArchived).to.equal(true);
    expect((await storedTicket(locked))?.isArchived).to.not.equal(true);
    expect((await storedTicket("A-1"))?.isArchived).to.not.equal(true);
  });

  it("applies the column conditions to the edited row and audits it, read at the column the row id key is stored in (fails when they read the field name)", async () => {
    const edited = await insertTicket({
      code: "E-1",
      status: OPEN_STATUS,
      note: "kept while open",
    });
    await insertTicket({ _id: "E-1", code: "E-decoy", status: OPEN_STATUS });

    await expectOk(
      owner.put(`${BY_REF_LOCATION}/edit?id=E-1`, {
        status: "closed",
        note: "hidden once closed",
      }),
    );

    const stored = await storedTicket(edited);
    expect(stored?.status).to.equal("closed");
    expect(stored?.note ?? null).to.equal(null);
    expect((await storedTicket("E-1"))?.status).to.equal(OPEN_STATUS);
    const [update] = await waitForAuditEvents(ROW_KEY_TICKETS_TABLE, "E-1", 1);
    expect(update.action).to.equal("update");
    expect(update.before).to.deep.equal({ status: OPEN_STATUS });
    expect(update.after).to.deep.equal({ status: "closed" });
  });
});
