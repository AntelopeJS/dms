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
import { ERASED_AUDIT_ACTOR_ID } from "../../db/models";
import { auditEventsOf, waitForAuditEvents } from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";

const HTTP_OK = 200;
const SETTLE_MS = 200;

const EVERY_LANGUAGE = { "x-content-language": "*" };
const Created = z.object({ _id: z.string() });

/** A note as the table view's forms send it: its title by language. */
interface NoteBody {
  title?: { en: string };
  secretNote?: string;
  status?: string;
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
    expect(JSON.stringify([created, statusOnly, secretOnly])).to.not.match(
      /first-secret|second-secret/,
    );
  });

  it("keeps the values of a deleted record and names the page that wrote it", async () => {
    const id = await createNote({
      title: { en: "Gone" },
      secretNote: "gone-secret",
      status: "open",
    });
    await notesOf(id, 1);

    const response = await owner.delete(
      `${AUDITED_NOTES_LOCATION}/delete?id=${id}`,
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);

    const [, removal] = await notesOf(id, 2);
    expect(removal.action).to.equal("delete");
    expect(removal.before).to.deep.equal({
      title: { en: "Gone" },
      status: "open",
    });
    expect(removal.page?.title).to.equal(AUDITED_NOTES_PAGE_TITLE);
    expect(removal.page?.path).to.match(/audited-notes$/);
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

    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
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
