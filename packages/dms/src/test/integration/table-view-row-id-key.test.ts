import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  BY_CODE_LOCATION,
  BY_REF_LOCATION,
  LOCKED_STATUS,
  OPEN_STATUS,
  ROW_KEY_TICKETS_TABLE,
  RowKeyTicketModel,
  SCANNED_LOCATION,
} from "../attachment-host/row-id-key";
import {
  fetchStoredText,
  findUploadToken,
  parseAttachmentMetadata,
  parseTableLayout,
  uploadAttachment,
} from "../helpers/attachments";
import { authorizedClient, registerUser } from "../helpers/auth";
import { auditEventsOf, waitForAuditEvents } from "../helpers/audit-events";
import { resetDatabase } from "../helpers/db";

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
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

const ListedRefs = z.object({
  results: z.array(z.object({ ref: z.string() })),
});
const BulkIds = z.object({ ids: z.array(z.string()) });
const SavedId = z.object({ _id: z.string() });

const sorted = (values: string[]) =>
  [...values].sort((a, b) => a.localeCompare(b));

const FILE_METADATA = "/api/files/metadata";

/** Uploads a text file for the scan column of `client`'s ticket form and answers its staged key. */
async function uploadScan(
  client: AxiosInstance,
  text: string,
): Promise<string> {
  const layout = await client.get("/dms/pagelayout", {
    params: { slug: "/row-key-scanned" },
  });
  const token = findUploadToken(
    parseTableLayout(layout).components.content.options?.formComponents.edit,
    `${SCANNED_LOCATION}#scan`,
  );
  const upload = await uploadAttachment({
    client,
    content: Buffer.from(text),
    mimetype: "text/plain",
    claims: {},
    token,
  });
  return upload.key;
}

const ScannedRow = z.object({ scan: z.string() });

/** The scan of the ticket `code` as the dashboard shows it: its key and the text its link downloads. */
async function shownScan(client: AxiosInstance, code: string) {
  const row = await client.get(`${SCANNED_LOCATION}/get?id=${code}`);
  expect(row.status, JSON.stringify(row.data)).to.equal(HTTP_OK);
  const { scan } = ScannedRow.parse(row.data);
  const file = await client.get(FILE_METADATA, {
    params: { resourceKey: scan },
  });
  expect(file.status, JSON.stringify(file.data)).to.equal(HTTP_OK);
  const { url } = parseAttachmentMetadata(file);
  return { key: scan, text: await fetchStoredText(url) };
}

/** The status a file's link is asked with once the file may be gone. */
async function fileStatus(client: AxiosInstance, key: string) {
  const file = await client.get(FILE_METADATA, {
    params: { resourceKey: key },
  });
  return file.status;
}

async function expectOk(request: Promise<{ status: number; data: unknown }>) {
  const response = await request;
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
}

/** Empties the database and answers a client signed in as its owner. */
async function freshOwner(): Promise<AxiosInstance> {
  await resetDatabase();
  const registered = await registerUser({ owner: true, name: "Owner" });
  return authorizedClient(registered.accessToken);
}

describe("[integration] a table view whose row id key is not the primary key", () => {
  let owner: AxiosInstance;

  before(async () => {
    owner = await freshOwner();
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

  it("lists the rows ids name at the column the row id key is stored in (fails when the list reads the field name)", async () => {
    await ticketAndDecoy("L-1", false);

    const listed = await owner.get(`${BY_REF_LOCATION}/list?ids=L-1`);

    expect(listed.status, JSON.stringify(listed.data)).to.equal(HTTP_OK);
    const refs = ListedRefs.parse(listed.data).results.map((row) => row.ref);
    expect(refs).to.deep.equal(["L-1"]);
  });

  it("reads one row at the column the row id key is stored in, and 404s an unknown key (fails when the get route reads the primary key)", async () => {
    await insertTicket({ _id: "G-1", code: "G-decoy", status: LOCKED_STATUS });
    await insertTicket({ code: "G-1", status: OPEN_STATUS });

    for (const location of [BY_CODE_LOCATION, BY_REF_LOCATION]) {
      const read = await owner.get(`${location}/get?id=G-1`);
      expect(read.status, JSON.stringify(read.data)).to.equal(HTTP_OK);
      expect(read.data).to.include({ status: OPEN_STATUS });
      const missing = await owner.get(`${location}/get?id=G-none`);
      expect(missing.status).to.equal(HTTP_NOT_FOUND);
    }
  });

  it("hands a bulk action every matching row by the value at the column the row id key is stored in (fails when it plucks the field name)", async () => {
    await ticketAndDecoy("B-1", false);
    const listed = await owner.get(`${BY_REF_LOCATION}/list?limit=500`);
    expect(listed.status, JSON.stringify(listed.data)).to.equal(HTTP_OK);
    const refs = ListedRefs.parse(listed.data).results.map((row) => row.ref);

    const matching = await owner.post(
      `${BY_REF_LOCATION}/matching?allMatching=true`,
    );

    expect(matching.status, JSON.stringify(matching.data)).to.equal(HTTP_OK);
    const { ids } = BulkIds.parse(matching.data);
    expect(ids).to.include("B-1");
    expect(sorted(ids)).to.deep.equal(sorted(refs));
  });
});

describe("[integration] a table view with a file column whose row id key is not the primary key", () => {
  let owner: AxiosInstance;

  before(async () => {
    owner = await freshOwner();
  });

  it("answers the row it adds to a table with a file column, and edits it by its key (fails when the added row is read back by its primary key at the row id key)", async () => {
    const added = await owner.post(`${SCANNED_LOCATION}/new`, { code: "S-1" });
    expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
    expect(added.data).to.include({ code: "S-1" });

    await expectOk(
      owner.put(`${SCANNED_LOCATION}/edit?id=S-1`, { code: "S-2" }),
    );
    const { _id } = SavedId.parse(added.data);
    expect((await storedTicket(_id))?.code).to.equal("S-2");
  });

  it("shows, replaces, removes and deletes the file an edit by the row id key stored, also once the key changed (fails when the files a row held are read at another row, which leaves them stored)", async () => {
    const edit = (code: string, body: { code?: string; scan?: string }) =>
      expectOk(owner.put(`${SCANNED_LOCATION}/edit?id=${code}`, body));
    await insertTicket({ code: "F-1", status: OPEN_STATUS });
    await insertTicket({ _id: "F-1", code: "F-decoy", status: OPEN_STATUS });

    await edit("F-1", { scan: await uploadScan(owner, "first") });
    const first = await shownScan(owner, "F-1");
    expect(first.text).to.equal("first");

    await edit("F-1", { code: "F-2" });
    expect(await shownScan(owner, "F-2")).to.deep.equal(first);

    await edit("F-2", { scan: await uploadScan(owner, "second") });
    const second = await shownScan(owner, "F-2");
    expect(second.text).to.equal("second");
    expect(await fileStatus(owner, first.key)).to.equal(HTTP_NOT_FOUND);

    await edit("F-2", { scan: "" });
    expect(await fileStatus(owner, second.key)).to.equal(HTTP_NOT_FOUND);

    await edit("F-2", { scan: await uploadScan(owner, "third") });
    const third = await shownScan(owner, "F-2");
    await expectOk(owner.delete(`${SCANNED_LOCATION}/delete?id=F-2`));
    expect(await fileStatus(owner, third.key)).to.equal(HTTP_NOT_FOUND);
  });
});

describe("[integration] a table view whose row id key holds one value on several rows", () => {
  let owner: AxiosInstance;

  before(async () => {
    owner = await freshOwner();
  });

  it("deletes no row of a key one of whose rows the row rules refuse, and the rows of a key they all allow (fails when one allowed row admits the key)", async () => {
    const lockedTwin = await insertTicket({
      code: "N-1",
      status: LOCKED_STATUS,
      isArchived: true,
    });
    const openTwin = await insertTicket({
      code: "N-1",
      status: OPEN_STATUS,
      isArchived: true,
    });
    const free = await insertTicket({
      code: "N-2",
      status: OPEN_STATUS,
      isArchived: true,
    });

    await expectOk(owner.delete(`${BY_CODE_LOCATION}/delete?id=N-1&id=N-2`));

    expect(await storedTicket(lockedTwin)).to.not.equal(undefined);
    expect(await storedTicket(openTwin)).to.not.equal(undefined);
    expect(await storedTicket(free)).to.equal(undefined);
  });

  it("archives no row of a key one of whose rows the row rules refuse (fails when one allowed row admits the key)", async () => {
    const lockedTwin = await insertTicket({
      code: "N-3",
      status: LOCKED_STATUS,
    });
    const openTwin = await insertTicket({ code: "N-3", status: OPEN_STATUS });

    await expectOk(owner.put(`${BY_CODE_LOCATION}/archive?ids=N-3`));

    expect((await storedTicket(lockedTwin))?.isArchived).to.not.equal(true);
    expect((await storedTicket(openTwin))?.isArchived).to.not.equal(true);
  });

  it("refuses an edit by a key one of whose rows the row rules refuse, and writes no row (fails when one allowed row admits the key)", async () => {
    const lockedTwin = await insertTicket({
      code: "N-4",
      status: LOCKED_STATUS,
    });
    const openTwin = await insertTicket({ code: "N-4", status: OPEN_STATUS });

    const response = await owner.put(`${BY_CODE_LOCATION}/edit?id=N-4`, {
      status: "closed",
    });

    expect(response.status, JSON.stringify(response.data)).to.equal(
      HTTP_FORBIDDEN,
    );
    expect((await storedTicket(lockedTwin))?.status).to.equal(LOCKED_STATUS);
    expect((await storedTicket(openTwin))?.status).to.equal(OPEN_STATUS);
  });
});
