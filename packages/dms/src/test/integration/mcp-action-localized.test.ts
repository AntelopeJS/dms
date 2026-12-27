import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import {
  AUDITED_NOTES_LOCATION,
  AUDITED_NOTES_TABLE,
} from "../attachment-host/audited-notes";
import {
  actionTokenOf,
  answerRequest,
  restoreAiConfig,
  setAgentActions,
  streamedExecute,
} from "../helpers/action-tools";
import {
  actionId,
  HTTP_ACCEPTED,
  OutcomeAnswer,
  propose,
  proposed,
  RefusalAnswer,
  refusalCode,
  TEST_TIMEOUT_MS,
  CHAT_CLIENT,
} from "../helpers/action-world";
import { waitForAuditEvents } from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import type { Person } from "../helpers/data-tools";

const NOTES_PAGE = "audited-notes";
const HTTP_OK = 200;
const EVERY_LANGUAGE = { "x-content-language": "*" };

const Note = z.looseObject({
  _id: z.string(),
  title: z.record(z.string(), z.string()).optional(),
  status: z.string().optional(),
});
const NoteList = z.object({ results: z.array(Note) });
const Elicitation = z.looseObject({ message: z.string() });
const ToolResult = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })).min(1),
  }),
});
const Diff = z.object({
  diff: z.array(
    z.object({
      changes: z.array(
        z.looseObject({
          field: z.string(),
          language: z.string().optional(),
          before: z.unknown(),
          after: z.unknown(),
        }),
      ),
    }),
  ),
});

let owner: Person;
let agentToken: string;

function ownerClient() {
  return authorizedClient(owner.accessToken);
}

async function noteWithTitle(title: Record<string, string>): Promise<string> {
  const created = await ownerClient().post(
    `${AUDITED_NOTES_LOCATION}/new`,
    { title, secretNote: "localized-secret", status: "open" },
    { headers: EVERY_LANGUAGE },
  );
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  const id = Note.parse(created.data)._id;
  await waitForAuditEvents(AUDITED_NOTES_TABLE, id, 1);
  return id;
}

async function storedNote(id: string) {
  const stored = await ownerClient().get(
    `${AUDITED_NOTES_LOCATION}/get?id=${id}`,
    { headers: EVERY_LANGUAGE },
  );
  return Note.parse(stored.data);
}

async function proposeAndRun(
  suffix: string,
  input: { [key: string]: JsonValue },
) {
  const preview = await proposed(agentToken, {
    actionId: await actionId(agentToken, NOTES_PAGE, suffix),
    input,
  });
  return { preview, ...(await accepted(preview.proposalId)) };
}

/** Runs a proposal from a client that accepts the confirmation, and answers the message it was asked with and the outcome. */
async function accepted(proposalId: string) {
  const sessionId = "elicit-localized";
  let message = "";
  const { messages } = await streamedExecute(
    agentToken,
    sessionId,
    proposalId,
    async (request) => {
      if (request.method !== "elicitation/create") return;
      message = Elicitation.parse(request.params).message;
      const status = await answerRequest(
        agentToken,
        sessionId,
        String(request.id),
        { action: "accept" },
      );
      expect(status).to.equal(HTTP_ACCEPTED);
    },
    { "mcp-client-capabilities": "elicitation" },
  );
  const text = ToolResult.parse(messages.at(-1)).result.content[0]?.text;
  return {
    message,
    outcome: OutcomeAnswer.parse(JSON.parse(text ?? "null")),
  };
}

async function editsOneLanguageOfALocalizedField(): Promise<void> {
  const id = await noteWithTitle({ en: "Draft", fr: "Brouillon" });

  const { preview, message, outcome } = await proposeAndRun("edit", {
    rowIds: [id],
    values: { title: { en: "Renamed by the agent" }, status: "done" },
  });

  expect(outcome.ok, JSON.stringify(outcome)).to.equal(true);
  const stored = await storedNote(id);
  expect(stored.title).to.deep.equal({
    en: "Renamed by the agent",
    fr: "Brouillon",
  });
  const [, edit] = await waitForAuditEvents(AUDITED_NOTES_TABLE, id, 2);
  expect(edit?.actor.kind).to.equal("agent");
  expect(edit?.changedFields).to.have.members(["title", "status"]);
  expect(Diff.parse(preview).diff[0]?.changes).to.deep.equal([
    {
      field: "title",
      label: "Title",
      language: "en",
      before: "Draft",
      after: "Renamed by the agent",
    },
    { field: "status", label: "Status", before: "open", after: "done" },
  ]);
  expect(message).to.include('Title (en) "Draft" -> "Renamed by the agent"');
  expect(message).to.not.include("(fr)");
}

async function undoesALocalizedEditInEveryLanguage(): Promise<void> {
  const id = await noteWithTitle({ en: "Kept", fr: "Gardé" });
  const { outcome } = await proposeAndRun("edit", {
    rowIds: [id],
    values: { title: { fr: "Changé" } },
  });
  expect(outcome.undoRef, JSON.stringify(outcome)).to.be.a("string");
  expect((await storedNote(id)).title).to.deep.equal({
    en: "Kept",
    fr: "Changé",
  });

  const undo = await proposed(agentToken, { undoOf: outcome.undoRef ?? "" });
  const undone = (await accepted(undo.proposalId)).outcome;

  expect(undone.ok, JSON.stringify(undone)).to.equal(true);
  expect((await storedNote(id)).title).to.deep.equal({
    en: "Kept",
    fr: "Gardé",
  });
}

async function addsARowWithALocalizedField(): Promise<void> {
  const title = { en: "Added by the agent", fr: "Ajoutée par l'agent" };

  const { preview, outcome } = await proposeAndRun("add", {
    values: { title, secretNote: "agent-secret", status: "open" },
  });

  expect(preview).to.deep.include({
    values: { title, secretNote: "agent-secret", status: "open" },
  });
  expect(outcome.ok, JSON.stringify(outcome)).to.equal(true);
  const listed = await ownerClient().get(
    `${AUDITED_NOTES_LOCATION}/list?limit=100`,
    { headers: EVERY_LANGUAGE },
  );
  const added = NoteList.parse(listed.data).results.find(
    (row) => row.title?.en === title.en,
  );
  expect(added?.title).to.deep.equal(title);
  const [created] = await waitForAuditEvents(
    AUDITED_NOTES_TABLE,
    added?._id ?? "",
    1,
  );
  expect(created?.actor.kind).to.equal("agent");
  expect(created?.changedFields).to.include("title");
}

async function namesARowByItsLocalizedLabel(): Promise<void> {
  const id = await noteWithTitle({ en: "Quarterly plan", fr: "Plan" });

  const preview = await proposed(agentToken, {
    actionId: await actionId(agentToken, NOTES_PAGE, "archive"),
    input: { rowIds: [id] },
  });

  expect(preview.rows.named).to.deep.equal([{ id, label: "Quarterly plan" }]);
}

async function refusesAPlainTextForALocalizedField(): Promise<void> {
  const id = await noteWithTitle({ en: "Plain" });

  const answer = await propose(agentToken, {
    actionId: await actionId(agentToken, NOTES_PAGE, "edit"),
    input: { rowIds: [id], values: { title: "Not by language" } },
  });

  expect(refusalCode(answer)).to.equal("bad_input");
  expect(RefusalAnswer.parse(answer.body).error.detail).to.include(
    'Title is translated: send its text by language, such as {"en":',
  );
  expect((await storedNote(id)).title).to.deep.equal({ en: "Plain" });
}

describe("[integration] /dms/mcp dashboard actions on a @Localized field", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(async () => {
    const registered = await registerUser({ owner: true, name: "Owner" });
    owner = { ...registered, tenantId: DEFAULT_TENANT_ID };
    agentToken = (await actionTokenOf(owner, "read-write", CHAT_CLIENT)).token;
  });

  beforeEach(async () => {
    setAgentActions(true);
  });

  after(async () => {
    restoreAiConfig();
  });

  it(
    "edits one language of a localized field, keeps the others, previews it by language and audits it (fails if the edit is sent without a content language or replaces the other languages)",
    editsOneLanguageOfALocalizedField,
  );

  it(
    "undoes a localized edit in every language (fails if the previous values are read without a content language)",
    undoesALocalizedEditInEveryLanguage,
  );

  it(
    "adds a row with a localized field and audits it (fails if the add is sent without a content language)",
    addsARowWithALocalizedField,
  );

  it(
    "names a row whose label field is localized by its text (fails if the member is asked to approve a row id)",
    namesARowByItsLocalizedLabel,
  );

  it(
    "refuses a plain text for a localized field and asks for its text by language (fails if the refusal does not say how to send the text by language)",
    refusesAPlainTextForALocalizedField,
  );
});
