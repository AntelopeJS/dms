import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import {
  AUDITED_NOTES_LOCATION,
  SEALED_STATUS,
} from "../attachment-host/audited-notes";
import {
  actionTokenOf,
  restoreAiConfig,
  setAgentActions,
} from "../helpers/action-tools";
import {
  ACT,
  actionId,
  CHAT_CLIENT,
  execute,
  HTTP_OK,
  OutcomeAnswer,
  propose,
  proposed,
  refusalCode,
  TEST_TIMEOUT_MS,
} from "../helpers/action-world";
import {
  clientOf,
  freshTenantId,
  newMember,
  type Person,
} from "../helpers/data-tools";
import { resetDatabase } from "../helpers/db";

const NOTES_PAGE = "audited-notes";
const NOTES_TABLE = `${NOTES_PAGE}.content`;
const EVERY_LANGUAGE = { headers: { "x-content-language": "*" } };
const SECRET = "stored-secret";

const Note = z.looseObject({
  _id: z.string(),
  secretNote: z.string().nullish(),
  status: z.string(),
});

let owner: Person;
let token: string;

function noteUrl(route: string, id: string): string {
  return `${AUDITED_NOTES_LOCATION}/${route}?id=${id}`;
}

async function addNote(status: string): Promise<string> {
  const added = await clientOf(owner).post(
    `${AUDITED_NOTES_LOCATION}/new`,
    { title: { en: "Note" }, secretNote: SECRET, status },
    EVERY_LANGUAGE,
  );
  expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
  return Note.parse(added.data)._id;
}

async function setStatus(id: string, status: string): Promise<void> {
  const set = await clientOf(owner).put(
    noteUrl("edit", id),
    { status },
    EVERY_LANGUAGE,
  );
  expect(set.status, JSON.stringify(set.data)).to.equal(HTTP_OK);
}

/** The note as stored, unsealed first since no one opens a sealed one. */
async function unsealed(id: string) {
  await setStatus(id, "open");
  const stored = await clientOf(owner).get(noteUrl("get", id), EVERY_LANGUAGE);
  return Note.parse(stored.data);
}

async function editArgs(id: string, values: { [key: string]: JsonValue }) {
  return {
    actionId: await actionId(token, NOTES_PAGE, "edit"),
    input: { rowIds: [id], values },
  };
}

async function ran(args: { [key: string]: JsonValue }): Promise<string> {
  const { proposalId } = await proposed(token, args);
  const outcome = OutcomeAnswer.parse((await execute(token, proposalId)).body);
  expect(outcome.ok, JSON.stringify(outcome)).to.equal(true);
  return outcome.undoRef ?? "";
}

describe("[integration] an agent's edit of an encrypted field its table does not list", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(async () => {
    await resetDatabase();
    setAgentActions(true);
    const tenant = freshTenantId("unreadable-secret");
    owner = await newMember(tenant, "owner");
    const editor = await newMember(tenant, [
      ACT,
      NOTES_PAGE,
      NOTES_TABLE,
      ...["list", "view", "edit"].map((action) => `${NOTES_TABLE}.${action}`),
    ]);
    token = (await actionTokenOf(editor, "read-write", CHAT_CLIENT)).token;
  });

  after(() => {
    restoreAiConfig();
  });

  it("is refused on a row the member can list but not open (fails when its undo would write null over the secret)", async () => {
    const id = await addNote(SEALED_STATUS);
    const answer = await propose(
      token,
      await editArgs(id, { secretNote: "new-secret" }),
    );
    expect(refusalCode(answer)).to.equal("unreadable_field");
    expect((await unsealed(id)).secretNote).to.equal(SECRET);
  });

  it("runs and is undone to the stored secret on a row the member can open (fails when every encrypted field is refused)", async () => {
    const id = await addNote("open");
    const undoOf = await ran(await editArgs(id, { secretNote: "new-secret" }));
    expect((await unsealed(id)).secretNote).to.equal("new-secret");
    await ran({ undoOf });
    expect((await unsealed(id)).secretNote).to.equal(SECRET);
  });

  it("is not undone once the member cannot open the row (fails when undoing that undo would write null over the secret)", async () => {
    const id = await addNote("open");
    const undoOf = await ran(await editArgs(id, { secretNote: "new-secret" }));
    await setStatus(id, SEALED_STATUS);
    expect(refusalCode(await propose(token, { undoOf }))).to.equal(
      "unreadable_field",
    );
  });

  it("still edits a listed field of a row the member cannot open (fails when the refusal ignores which field is written)", async () => {
    const id = await addNote(SEALED_STATUS);
    await ran(await editArgs(id, { status: "done" }));
    const stored = await clientOf(owner).get(
      noteUrl("get", id),
      EVERY_LANGUAGE,
    );
    expect(Note.parse(stored.data)).to.include({
      status: "done",
      secretNote: SECRET,
    });
  });
});
