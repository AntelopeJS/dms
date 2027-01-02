import { createHash, randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { applyConfig } from "../../config";
import { forEachTenantId, MockupFeedbackModel } from "../../db";
import {
  historyDirectory,
  type ImportedAnnotations,
  type QuestionList,
  listAnnotations,
  type MockupAnnotation,
  readIdentifiedVersions,
  recordVersion,
  versionDigest,
} from "../../mockup";
import {
  type StagingFeedbackFetch,
  type StagingMockup,
  STUDIO_PERMISSION_ID,
  STUDIO_TOKEN_ENV,
  startStagingStudio,
} from "../../mockup/staging";

import { memberHolding } from "../helpers/auth";
import { DESK, ON_PAGE, useImport } from "../helpers/customer-comments";
import { clientOf, freshTenantId, newMember } from "../helpers/data-tools";
import { getBaseUrl } from "../helpers/http";
import { MOCKUP_API } from "../helpers/mockup-routes";
import { stopStagingStudio } from "../helpers/studio-staging";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_CONFLICT = 409;
const TOKEN = randomBytes(24).toString("hex");
const STUDIO = "/api/studio/desk";
const FETCH = `${MOCKUP_API}/desk/staging/feedback`;
const QUESTION_ANSWERS = `${MOCKUP_API}/desk/questions/answers`;
const QUESTION = 1_798_756_648_367;

/** The comments of the desk, as the development checkout's file holds them. */
async function notesOf(mockups: string): Promise<MockupAnnotation[]> {
  return (await listAnnotations(DESK, mockups)) ?? [];
}

async function fileDigest(mockups: string): Promise<string> {
  return createHash("sha1")
    .update(await readFile(join(mockups, "desk", "annotations.json")))
    .digest("hex");
}

/** Records a version of the desk titled `title`, then draws every version, as the development Studio does with `studio.staging` on. */
async function makeVersion(mockups: string, title: string): Promise<void> {
  const spec = {
    version: 1,
    title,
    pages: [
      { id: "home", title: "Home", tree: [] },
      { id: "quotes", title: "Quotes", tree: [] },
    ],
  };
  await recordVersion(mockups, DESK, spec, { by: "ai", sealed: true });
  const folder = join(historyDirectory(mockups, DESK), "views");
  await mkdir(folder, { recursive: true });
  for (const { id, version } of await readIdentifiedVersions(mockups, DESK)) {
    const view = {
      id,
      content: versionDigest(version),
      at: version.at,
      title,
      pages: [
        { id: "home", title: "Home" },
        { id: "quotes", title: "Quotes" },
      ],
      diagram: { frames: [], sections: [], arrows: [] },
      spaces: [],
      flows: [],
      keys: {},
    };
    await writeFile(join(folder, `${id}.json`), JSON.stringify(view));
  }
}

/** The development checkout's mockup, copied over the staging's, as a deployment does. */
async function deploy(mockups: string, staging: string): Promise<void> {
  await rm(join(staging, "desk"), { recursive: true, force: true });
  await cp(join(mockups, "desk"), join(staging, "desk"), { recursive: true });
}

/** Fetches the staging's comments into the development checkout as the Studio's Get the staging comments does, every comment on the page it names. */
async function fetchInto(owner: AxiosInstance): Promise<ImportedAnnotations> {
  const fetched = await owner.get<StagingFeedbackFetch>(FETCH);
  expect(fetched.status, JSON.stringify(fetched.data)).to.equal(HTTP_OK);
  const rows = fetched.data.feedback;
  const imported = await owner.post<ImportedAnnotations>(
    `${MOCKUP_API}/desk/annotations/import`,
    {
      staging: true,
      comments: rows
        .filter(({ kind }) => kind === "comment")
        .map(({ id, page, text, at, version, workspace }) => ({
          id,
          page,
          text,
          at,
          version,
          workspace,
          offset: ON_PAGE,
        })),
      answers: rows
        .filter(({ kind }) => kind === "reply")
        .map(({ id, comment, text, at, workspace }) => ({
          id,
          comment,
          text,
          at,
          workspace,
        })),
    },
  );
  expect(imported.status, JSON.stringify(imported.data)).to.equal(HTTP_OK);
  const given = rows
    .filter(({ kind }) => kind === "answer")
    .map(({ id, question, text, at, workspace }) => ({
      id,
      question,
      text,
      at,
      workspace,
    }));
  if (given.length > 0) {
    const answered = await owner.post(QUESTION_ANSWERS, { answers: given });
    expect(answered.status, JSON.stringify(answered.data)).to.equal(HTTP_OK);
  }
  return imported.data;
}

/** A comment of `member` on the desk's home page of the staging. */
const pin = (member: AxiosInstance, id: string, text: string) =>
  member.put(`${STUDIO}/comments/${id}`, { page: "home", x: 40, y: 60, text });

/**
 * A development checkout of the desk, with its first version drawn and
 * deployed to a staging served with `DMS_STUDIO_TOKEN` from the same API,
 * which its `studio.stagingUrl` names, before each test, with no comment on
 * either side.
 */
function useStagingFetch() {
  const { owner, mockups, reply } = useImport();
  const staging = { dir: "" };

  before(async () => {
    staging.dir = await mkdtemp(join(tmpdir(), "dms-studio-fetch-"));
    process.env[STUDIO_TOKEN_ENV] = TOKEN;
    applyConfig({ studio: { stagingUrl: getBaseUrl() } });
    startStagingStudio(staging.dir);
  });

  after(async () => {
    stopStagingStudio();
    delete process.env[STUDIO_TOKEN_ENV];
    applyConfig({ studio: { stagingUrl: "" } });
    await rm(staging.dir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await forEachTenantId(async (tenant) => {
      await GetModel(MockupFeedbackModel, tenant)
        .table.getAll("desk", "mockup")
        .delete()
        .run();
    });
    await rm(join(mockups(), "desk", "history"), {
      recursive: true,
      force: true,
    });
    await makeVersion(mockups(), "Desk 1");
    await deploy(mockups(), staging.dir);
  });

  return {
    owner,
    mockups,
    reply,
    fetch: () => fetchInto(owner()),
    release: async (title: string) => {
      await makeVersion(mockups(), title);
      await deploy(mockups(), staging.dir);
    },
    deploy: () => deploy(mockups(), staging.dir),
  };
}

describe("[integration] the Studio gets the comments of its staging, and a version closes only what it answers", () => {
  const { mockups, reply, fetch, release } = useStagingFetch();

  it("closes on the staging only the comments a deployed version answers: one pinned after the fetch stays open with its version, and one a member wrote on since stays open (fails when a version closes every comment, or an answer written after the fetch is lost)", async () => {
    const customer = await memberHolding([STUDIO_PERMISSION_ID]);
    const colleague = await memberHolding([STUDIO_PERMISSION_ID]);
    await pin(customer, "comment-aaa", "The total is wrong");
    await pin(customer, "comment-bbb", "Show the margin");
    expect((await fetch()).added).to.deep.equal(["comment-aaa", "comment-bbb"]);

    await pin(customer, "comment-ccc", "Add a due date");
    const late = await colleague.put(`${STUDIO}/replies/reply-bbb-1`, {
      comment: "comment-bbb",
      text: "And the margin rate",
    });
    expect(late.status).to.equal(HTTP_OK);
    await reply("comment-aaa", { text: "Fixed", outcome: "fixed" });
    await reply("comment-bbb", { text: "Margin added", outcome: "fixed" });
    await release("Desk 2");

    const read = await customer.get<StagingMockup>(STUDIO);
    expect(read.data.file.version).to.equal(2);
    expect(
      read.data.file.conversations.map(({ id, status, messages }) => ({
        id,
        status,
        said: messages.map(({ from, text }) => `${from}: ${text}`),
      })),
    ).to.deep.equal([
      {
        id: "comment-aaa",
        status: "resolved",
        said: ["customer: The total is wrong", "team: Fixed"],
      },
      {
        id: "comment-bbb",
        status: "open",
        said: ["customer: Show the margin", "team: Margin added"],
      },
    ]);
    expect(
      read.data.feedback.map(({ id, version }) => ({ id, version })),
    ).to.deep.equal([
      { id: "comment-ccc", version: 1 },
      { id: "reply-bbb-1", version: 1 },
    ]);

    expect(await fetch()).to.deep.include({
      added: ["comment-ccc"],
      answered: ["reply-bbb-1"],
      unchanged: ["comment-aaa", "comment-bbb"],
    });
    expect(
      (await notesOf(mockups())).map(
        ({ id, status, version, workspace, messages = [] }) => ({
          id,
          status,
          version,
          workspace,
          said: messages.map(({ from, text }) => `${from}: ${text}`),
        }),
      ),
    ).to.deep.equal([
      {
        id: "customer-comment-aaa",
        status: "resolved",
        version: 1,
        workspace: DEFAULT_TENANT_ID,
        said: ["team: Fixed"],
      },
      {
        id: "customer-comment-bbb",
        status: "open",
        version: 1,
        workspace: DEFAULT_TENANT_ID,
        said: ["team: Margin added", "customer: And the margin rate"],
      },
      {
        id: "customer-comment-ccc",
        status: "open",
        version: 1,
        workspace: DEFAULT_TENANT_ID,
        said: [],
      },
    ]);
  });

  it("doubles nothing when it fetches the same comments again (fails when a fetch adds a comment or an answer it brought already)", async () => {
    const customer = await memberHolding([STUDIO_PERMISSION_ID]);
    const colleague = await memberHolding([STUDIO_PERMISSION_ID]);
    await pin(customer, "comment-aaa", "The total is wrong");
    await colleague.put(`${STUDIO}/replies/reply-aaa-1`, {
      comment: "comment-aaa",
      text: "Agreed",
    });

    await fetch();
    const before = await fileDigest(mockups());
    const again = await fetch();

    expect(again).to.deep.equal({
      added: [],
      updated: [],
      answered: [],
      unchanged: ["comment-aaa", "reply-aaa-1"],
      missing: [],
      withdrawn: [],
    });
    expect(await fileDigest(mockups())).to.equal(before);
    expect((await notesOf(mockups())).map(({ id }) => id)).to.deep.equal([
      "customer-comment-aaa",
    ]);
  });
});

describe("[integration] the Studio gets the comments of its staging, after a member deleted one", () => {
  const { mockups, reply, fetch, release } = useStagingFetch();

  it("keeps a comment its author deleted on the staging, resolved with the team's reply, and never shows it there again (fails when the reply the team wrote meanwhile brings it back, a fetch adds it again, or the team's reply is lost)", async () => {
    const customer = await memberHolding([STUDIO_PERMISSION_ID]);
    await pin(customer, "comment-aaa", "The total is wrong");
    await pin(customer, "comment-bbb", "Show the margin");
    await fetch();

    const deleted = await customer.delete(`${STUDIO}/comments/comment-aaa`);
    expect(deleted.status).to.equal(HTTP_OK);
    await reply("comment-aaa", { text: "Fixed", outcome: "fixed" });
    await reply("comment-bbb", { text: "Planned", outcome: "planned" });
    await release("Desk 2");
    const shown = await customer.get<StagingMockup>(STUDIO);
    expect(shown.data.file.conversations.map(({ id }) => id)).to.deep.equal([
      "comment-bbb",
    ]);

    const fetched = await fetch();
    const again = await fetch();

    expect([fetched.withdrawn, again.withdrawn]).to.deep.equal([
      ["comment-aaa"],
      [],
    ]);
    const notes = await notesOf(mockups());
    expect(notes.map(({ id }) => id)).to.deep.equal([
      "customer-comment-aaa",
      "customer-comment-bbb",
    ]);
    expect(notes[0]).to.include({ status: "resolved" });
    expect(notes[0]?.withdrawnAt).to.be.a("string");
    expect(notes[0]?.messages?.map(({ text }) => text)).to.deep.equal([
      "Fixed",
    ]);
  });
});

describe("[integration] the Studio gets the comments of its staging, after one fetch missed them", () => {
  const { mockups, reply, fetch } = useStagingFetch();

  it("gives back the status each comment had, with the team's reply, once a fetch brings it again (fails when a fetch that lacks a comment withdraws it for good, or its return opens a comment the team resolved)", async () => {
    const customer = await memberHolding([STUDIO_PERMISSION_ID]);
    await pin(customer, "comment-aaa", "The total is wrong");
    await pin(customer, "comment-bbb", "Show the margin");
    await fetch();
    await reply("comment-aaa", { text: "Fixed", outcome: "fixed" });
    const rows = GetModel(MockupFeedbackModel, DEFAULT_TENANT_ID).table;
    const held = await rows.getAll("desk", "mockup").run();
    await rows.getAll("desk", "mockup").delete().run();
    const missed = await fetch();
    await rows.insert(held).run();
    const back = await fetch();

    expect([missed.withdrawn, back.updated]).to.deep.equal([
      ["comment-aaa", "comment-bbb"],
      ["comment-aaa", "comment-bbb"],
    ]);
    expect(
      (await notesOf(mockups())).map(
        ({ id, status, withdrawnAt, messages = [] }) => ({
          id,
          status,
          withdrawnAt,
          said: messages.map(({ text }) => text),
        }),
      ),
    ).to.deep.equal([
      {
        id: "customer-comment-aaa",
        status: "resolved",
        withdrawnAt: undefined,
        said: ["Fixed"],
      },
      {
        id: "customer-comment-bbb",
        status: "open",
        withdrawnAt: undefined,
        said: [],
      },
    ]);
  });
});

describe("[integration] the Studio gets the comments of its staging, and who reads them", () => {
  const { owner, mockups, reply, fetch, deploy: redeploy } = useStagingFetch();

  it("shows a workspace's conversations to that workspace alone, resolved once the team fixed them (fails when another workspace reads them, or the spaces a member left around a reply keep its conversation open)", async () => {
    const other = freshTenantId("studio-other");
    await GetModel(TenantModel)
      .table.insert({ _id: other, name: "Other" })
      .run();
    const customer = await memberHolding([STUDIO_PERMISSION_ID]);
    const stranger = clientOf(await newMember(other, [STUDIO_PERMISSION_ID]));
    await pin(customer, "comment-aaa", "The total is wrong");
    await pin(stranger, "comment-zzz", "Their own comment");
    await customer.put(`${STUDIO}/replies/reply-aaa-1`, {
      comment: "comment-aaa",
      text: "And the VAT \n",
    });

    const fetched = await fetch();
    expect(fetched.added).to.have.members(["comment-aaa", "comment-zzz"]);
    await reply("comment-aaa", { text: "Fixed", outcome: "fixed" });
    await reply("comment-zzz", { text: "Done", outcome: "fixed" });
    await redeploy();

    const mine = await customer.get<StagingMockup>(STUDIO);
    const theirs = await stranger.get<StagingMockup>(STUDIO);
    expect(
      [mine, theirs].map(({ data }) =>
        data.file.conversations.map(({ id, status }) => `${id} ${status}`),
      ),
    ).to.deep.equal([["comment-aaa resolved"], ["comment-zzz resolved"]]);
    expect(JSON.stringify(theirs.data)).not.to.include("The total is wrong");
  });

  it("keeps each workspace's answer to a question, and leaves the question open to a workspace that gave none (fails when an answer of one workspace replaces another's, or closes the question for every workspace)", async () => {
    await mkdir(join(mockups(), "desk", "questions"), { recursive: true });
    await writeFile(
      join(mockups(), "desk", "questions", `${QUESTION}.json`),
      JSON.stringify({
        id: QUESTION,
        by: "team",
        createdAt: "2026-12-30T10:00:00.000Z",
        number: "1",
        text: "Who approves a refund?",
        status: "open",
      }),
    );
    await redeploy();
    const other = freshTenantId("studio-answers");
    await GetModel(TenantModel)
      .table.insert({ _id: other, name: "Other" })
      .run();
    const customer = await memberHolding([STUDIO_PERMISSION_ID]);
    const stranger = clientOf(await newMember(other, [STUDIO_PERMISSION_ID]));
    const answerAt = `${STUDIO}/answers/${QUESTION}`;
    expect((await customer.put(answerAt, { text: "Finance" })).status).to.equal(
      HTTP_OK,
    );

    await fetch();
    await redeploy();
    const theirs = await stranger.get<StagingMockup>(STUDIO);
    const late = await stranger.put(answerAt, { text: "The owner" });
    const rows = (await owner().get<StagingFeedbackFetch>(FETCH)).data.feedback;
    const { id } = rows.find(
      ({ workspace }) => workspace === DEFAULT_TENANT_ID,
    ) ?? { id: "" };
    const sameMember = await owner().post(QUESTION_ANSWERS, {
      answers: [
        {
          id,
          question: QUESTION,
          text: "Legal",
          at: new Date().toISOString(),
          workspace: other,
        },
      ],
    });

    expect(
      theirs.data.file.questions.map(({ status }) => status),
    ).to.deep.equal(["open"]);
    expect([late.status, sameMember.status]).to.deep.equal([HTTP_OK, HTTP_OK]);
    const list = await owner().get<QuestionList>(
      `${MOCKUP_API}/desk/questions`,
    );
    expect(
      list.data.questions[0]?.answers?.map(
        ({ text, workspace }) => `${workspace}: ${text}`,
      ),
    ).to.deep.equal([`${DEFAULT_TENANT_ID}: Finance`, `${other}: Legal`]);
  });

  it("answers the staging's comments to the caller that presents DMS_STUDIO_TOKEN alone, never to a member's session, and fetches nothing while the variable is unset (fails when a member, a wrong token or none reads every workspace's comments)", async () => {
    const customer = await memberHolding([STUDIO_PERMISSION_ID]);
    await pin(customer, "comment-aaa", "The total is wrong");
    const route = `${STUDIO}/feedback`;
    const as = (token: string) => ({
      headers: { Authorization: `Bearer ${token}` },
    });

    const bySession = await customer.get(route);
    const byWrongToken = await customer.get(route, as("x".repeat(48)));
    const byToken = await customer.get<StagingFeedbackFetch>(route, as(TOKEN));
    delete process.env[STUDIO_TOKEN_ENV];
    const unset = await owner().get(FETCH);
    process.env[STUDIO_TOKEN_ENV] = TOKEN;

    expect(
      [bySession, byWrongToken, byToken, unset].map(({ status }) => status),
    ).to.deep.equal([
      HTTP_UNAUTHORIZED,
      HTTP_UNAUTHORIZED,
      HTTP_OK,
      HTTP_CONFLICT,
    ]);
    expect(byToken.data.feedback).to.have.length(1);
    expect(Object.keys(byToken.data.feedback[0] ?? {}).sort()).to.deep.equal([
      "at",
      "id",
      "kind",
      "page",
      "text",
      "version",
      "workspace",
      "x",
      "y",
    ]);
  });
});
