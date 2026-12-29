import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  AUDITED_CONTACTS_LOCATION,
  AUDITED_CONTACTS_TABLE,
} from "../attachment-host/audited";
import {
  AUDITED_NOTES_LOCATION,
  AUDITED_NOTES_PAGE_TITLE,
  AUDITED_NOTES_TABLE,
} from "../attachment-host/audited-notes";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ERASED_AUDIT_ACTOR_ID } from "../../db/models";
import {
  generateMemberAccessToken,
  issueMemberToken,
  verifyMemberToken,
} from "../../implementations/dms-auth";
import { claimsOf } from "../helpers/data-tools";
import { auditEventsOf, waitForAuditEvents } from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import { erasuresEnded } from "../helpers/db";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_LAST_CLIENT_ERROR = 499;
const SETTLE_MS = 200;

const EVERY_LANGUAGE = { "x-content-language": "*" };
const Created = z.object({ _id: z.string() });
const StoredNote = z.object({ title: z.record(z.string(), z.string()) });

/** A note as the table view's forms send it: its title by language. */
interface NoteBody {
  title?: { en: string; fr?: string };
  secretNote?: string;
  status?: string;
  due?: string;
  reviewOn?: string;
}

const notesOf = (id: string, count: number) =>
  waitForAuditEvents(AUDITED_NOTES_TABLE, id, count);

describe("[integration] audit trail of fields stored by a modifier", () => {
  let owner: AxiosInstance;

  before(async () => {
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
  });

  async function createNote(body: NoteBody): Promise<string> {
    const response = await owner.post(`${AUDITED_NOTES_LOCATION}/new`, body, {
      headers: EVERY_LANGUAGE,
    });
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    return Created.parse(response.data)._id;
  }

  async function editNote(id: string, body: NoteBody) {
    const response = await owner.put(
      `${AUDITED_NOTES_LOCATION}/edit?id=${id}`,
      body,
      { headers: EVERY_LANGUAGE },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  }

  it("records a renamed @Localized field with its values by language", async () => {
    const id = await createNote({
      title: { en: "Draft" },
      secretNote: "draft-secret",
      status: "open",
    });
    const [created] = await notesOf(id, 1);
    expect(created.changedFields).to.include.members(["title", "status"]);
    expect(created.after).to.deep.include({ title: { en: "Draft" } });

    await editNote(id, { title: { en: "Final" } });

    const [, renamed] = await notesOf(id, 2);
    expect(renamed.changedFields).to.deep.equal(["title"]);
    expect(renamed.before).to.deep.equal({ title: { en: "Draft" } });
    expect(renamed.after).to.deep.equal({ title: { en: "Final" } });
  });

  it("names a changed @Encrypted field, never its value, and not one written again unchanged", async () => {
    const id = await createNote({
      title: { en: "Kept" },
      secretNote: "first-secret",
    });
    await notesOf(id, 1);

    await editNote(id, { secretNote: "first-secret", status: "done" });
    await editNote(id, { secretNote: "second-secret" });

    const [created, statusOnly, secretOnly] = await notesOf(id, 3);
    expect(created.changedFields).to.include("secretNote");
    expect(statusOnly.changedFields).to.deep.equal(["status"]);
    expect(secretOnly.changedFields).to.deep.equal(["secretNote"]);
    expect(secretOnly.before).to.equal(undefined);
    expect(secretOnly.after).to.equal(undefined);
    expect(secretOnly.valueKinds).to.deep.equal({ secretNote: "secret" });
    expect(JSON.stringify([created, statusOnly, secretOnly])).to.not.match(
      /first-secret|second-secret/,
    );
  });

  it("keeps the values of a deleted record and names the page that wrote it", async () => {
    const id = await createNote({
      title: { en: "Gone", fr: "Parti" },
      secretNote: "gone-secret",
      status: "open",
      due: "2026-12-08T10:00:00.000Z",
      reviewOn: "2026-12-09T00:00:00.000Z",
    });
    await notesOf(id, 1);

    const archived = await owner.put(
      `${AUDITED_NOTES_LOCATION}/archive?ids=${id}`,
    );
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);
    const response = await owner.delete(
      `${AUDITED_NOTES_LOCATION}/delete?id=${id}`,
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, , removal] = await notesOf(id, 3);
    expect(removal.action).to.equal("delete");
    expect(removal.before).to.deep.include({
      title: { en: "Gone", fr: "Parti" },
      status: "open",
    });
    expect(removal.before?.due).to.match(/^2026-12-08T10:00:00/);
    expect(removal.valueKinds).to.deep.equal({
      title: "localized",
      due: "date",
      reviewOn: "day",
    });
    expect(removal.recordLabel).to.deep.equal({ en: "Gone", fr: "Parti" });
    expect(removal.page?.title).to.equal(AUDITED_NOTES_PAGE_TITLE);
    expect(removal.page?.path).to.match(/audited-notes$/);
    expect(removal.page?.tableId).to.equal("content");
  });
});

describe("[integration] audit trail of an archive on a table that records every value", () => {
  let owner: AxiosInstance;

  before(async () => {
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
  });

  it("records the archive flag before and after an archive and a restore, and the record's name", async () => {
    const created = await owner.post(
      `${AUDITED_NOTES_LOCATION}/new`,
      { title: { en: "Shelved" }, secretNote: "shelved-secret" },
      { headers: EVERY_LANGUAGE },
    );
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const id = Created.parse(created.data)._id;
    await notesOf(id, 1);

    for (const route of ["archive", "restore"]) {
      const response = await owner.put(
        `${AUDITED_NOTES_LOCATION}/${route}?ids=${id}`,
      );
      expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    }

    const [, archived, restored] = await notesOf(id, 3);
    expect(archived.before).to.deep.equal({ isArchived: false });
    expect(archived.after).to.deep.equal({ isArchived: true });
    expect(restored.before).to.deep.equal({ isArchived: true });
    expect(restored.after).to.deep.equal({ isArchived: false });
    expect(archived.recordLabel).to.deep.equal({ en: "Shelved" });
  });
});

describe("[integration] an agent's edit of a @Localized field", () => {
  let owner: AxiosInstance;
  let agent: AxiosInstance;

  before(async () => {
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = authorizedClient(registered.accessToken);
    const issued = await issueMemberToken({
      userId: registered.userId,
      tenantId: DEFAULT_TENANT_ID,
      scope: "read-write",
      ttlMs: 60_000,
      sessionId: claimsOf(registered.accessToken).sessionId,
      client: "audit-test-client",
    });
    const principal = await verifyMemberToken(issued.token);
    agent = authorizedClient(generateMemberAccessToken(principal).token);
  });

  async function agentNote(): Promise<string> {
    const created = await owner.post(
      `${AUDITED_NOTES_LOCATION}/new`,
      { title: { en: "Draft" }, secretNote: "agent-secret", status: "open" },
      { headers: EVERY_LANGUAGE },
    );
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const id = Created.parse(created.data)._id;
    await notesOf(id, 1);
    return id;
  }

  async function storedTitle(id: string): Promise<Record<string, string>> {
    const stored = await owner.get(`${AUDITED_NOTES_LOCATION}/get?id=${id}`, {
      headers: EVERY_LANGUAGE,
    });
    return StoredNote.parse(stored.data).title;
  }

  it("records the title an agent renames in every language, with the values by language", async () => {
    const id = await agentNote();

    const response = await agent.put(
      `${AUDITED_NOTES_LOCATION}/edit?id=${id}`,
      { title: { en: "Renamed by the agent" }, status: "done" },
      { headers: EVERY_LANGUAGE },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, edit] = await notesOf(id, 2);
    expect(await storedTitle(id)).to.deep.equal({ en: "Renamed by the agent" });
    expect(edit.actor.kind).to.equal("agent");
    expect(edit.changedFields).to.have.members(["title", "status"]);
    expect(edit.before).to.deep.include({ title: { en: "Draft" } });
    expect(edit.after).to.deep.include({
      title: { en: "Renamed by the agent" },
    });
  });

  it("refuses an agent's edit that sends a title by language without a content language, and records nothing", async () => {
    const id = await agentNote();

    const response = await agent.put(
      `${AUDITED_NOTES_LOCATION}/edit?id=${id}`,
      { title: { en: "Never stored" }, status: "done" },
    );
    expect(response.status, JSON.stringify(response.data)).to.be.within(
      HTTP_BAD_REQUEST,
      HTTP_LAST_CLIENT_ERROR,
    );
    expect(JSON.stringify(response.data)).to.contain("x-content-language");

    expect(await storedTitle(id)).to.deep.equal({ en: "Draft" });
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    expect(await auditEventsOf(AUDITED_NOTES_TABLE, id)).to.have.length(1);
  });
});

describe("[integration] audit trail of a deleted member", () => {
  it("erases the member's name, address and browser from their events, and keeps the others'", async () => {
    const stays = await registerUser({ owner: true, name: "Stays" });
    const leaves = await registerUser({ owner: true, name: "Leaves" });
    const leaving = authorizedClient(leaves.accessToken);
    const created = await leaving.post(
      `${AUDITED_CONTACTS_LOCATION}/new`,
      { name: "Written by a leaver" },
      { headers: { "user-agent": "leaver-browser" } },
    );
    const id = Created.parse(created.data)._id;
    await authorizedClient(stays.accessToken).put(
      `${AUDITED_CONTACTS_LOCATION}/edit?id=${id}`,
      { name: "Edited by a stayer" },
    );
    const [written] = await waitForAuditEvents(AUDITED_CONTACTS_TABLE, id, 2);
    expect(written.origin.userAgent).to.equal("leaver-browser");

    const deletion = await leaving.post(
      "/dms/pages/settings/user/profile/account-deletion",
      { password: leaves.password, confirmation: leaves.email },
    );
    expect(deletion.status, JSON.stringify(deletion.data)).to.equal(HTTP_OK);

    await erasuresEnded();
    const [erased, kept] = await auditEventsOf(AUDITED_CONTACTS_TABLE, id);
    expect(erased.actor).to.deep.equal({
      kind: "user",
      id: ERASED_AUDIT_ACTOR_ID,
      name: "",
    });
    expect(erased.origin).to.deep.equal({ surface: "dashboard" });
    expect(erased.changedFields).to.deep.equal(written.changedFields);
    expect(JSON.stringify(erased)).to.not.include(leaves.userId);
    expect(kept.actor).to.deep.equal({
      kind: "user",
      id: stays.userId,
      name: "Stays",
    });
  });
});
