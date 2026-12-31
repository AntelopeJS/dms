import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { getRegisteredRouteHandlers } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  internal as pageInterfaceInternal,
  PageMetadata,
  pageRoutePath,
} from "@antelopejs/interface-dms/page";
import { UnregisterPermission } from "@antelopejs/interface-dms/permissions";
import { expect } from "chai";
import { MockupFeedbackModel } from "../../db";
import {
  endStagingStudio,
  type PublishedMockup,
  STUDIO_PERMISSION_ID,
  startStagingStudio,
} from "../../mockup/staging";
import type { RoleEditorPermissionNode } from "../../pages/permissions";
import { authorizedClient, memberHolding, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const API = "/api/studio";
const MOCKUP = "kora";
const EDITOR_TREE = pageRoutePath("/settings/workspace/roles", "/editor-tree");

/** Words only the mockup's own files hold, which the staging must never answer. */
const TEAM_COMMENT = "TEAM-ONLY: the margins look off";
const DRAFT_QUESTION = "DRAFT-ONLY: should refunds need approval?";
const UNSENT_REPLY = "UNSENT-ONLY: we will fix it next week";
const EXTRA_KEY = "EXTRA-ONLY: a key the published file must not carry";

/** The open question's id, as the Studio names a question: the time it was asked, in milliseconds. */
const OPEN_QUESTION = 1_798_756_648_367;

/** The smallest bytes that read as a WebP picture. */
const WEBP = Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 tiny", "latin1");
const WEBP_DIGEST = createHash("sha1").update(WEBP).digest("hex");

function publishedFile(version: number) {
  const picture = { thumbnail: WEBP_DIGEST, full: WEBP_DIGEST, height: 800 };
  return {
    id: `export-${version}`,
    mockup: MOCKUP,
    title: "Kora",
    locale: "en",
    replyTo: "",
    exportedOn: "31 December 2026",
    version,
    pages: [
      {
        id: "sale",
        title: "Sale",
        picture,
        states: [
          {
            id: "sale~refused",
            title: "Card refused",
            stateOf: "Sale",
            picture,
          },
        ],
      },
    ],
    diagram: { frames: [], sections: [], arrows: [] },
    spaces: [],
    flows: [],
    questions: [
      {
        id: OPEN_QUESTION,
        number: "1",
        text: "Who approves a refund?",
        status: "open",
      },
      { id: 2, number: "2", text: "Done?", status: "answered", answer: "Yes" },
    ],
    versions: [],
    conversations: [
      {
        id: "c-earlier",
        page: "sale",
        version: version - 1,
        messages: [
          { from: "customer", text: "The total is wrong" },
          { from: "team", text: "Fixed in this version", outcome: "fixed" },
        ],
      },
    ],
    texts: { add_comment: "Add a comment" },
    teamNotes: EXTRA_KEY,
  };
}

/** The mockup's own files as a development checkout deploys them: its spec, the team's comments, a draft question, a reply not sent, and what it published. */
async function writeMockup(mockupsDir: string, version: number): Promise<void> {
  const folder = join(mockupsDir, MOCKUP);
  await mkdir(join(folder, "staging", "images"), { recursive: true });
  await mkdir(join(folder, "questions"), { recursive: true });
  await writeFile(
    join(folder, "spec.json"),
    JSON.stringify({ version: 1, pages: [] }),
  );
  await writeFile(
    join(folder, "annotations.json"),
    JSON.stringify({
      version: 4,
      annotations: [
        { id: "a-team", status: "open", text: TEAM_COMMENT },
        {
          id: "customer-c-earlier",
          status: "open",
          text: "The total is wrong",
          messages: [
            {
              id: "m1",
              from: "team",
              text: UNSENT_REPLY,
              at: "2026-12-30T10:00:00.000Z",
            },
          ],
        },
      ],
    }),
  );
  await writeFile(
    join(folder, "questions", "3.json"),
    JSON.stringify({ id: 3, status: "draft", text: DRAFT_QUESTION }),
  );
  await writeFile(
    join(folder, "staging", "images", `${WEBP_DIGEST}.webp`),
    WEBP,
  );
  await writeFile(
    join(folder, "staging", "file.json"),
    JSON.stringify(publishedFile(version)),
  );
}

/** Every file under `folder`, by its path, with the digest of its bytes. */
async function snapshot(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const entry of await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(folder, path)] = createHash("sha1")
      .update(await readFile(path))
      .digest("hex");
  }
  return files;
}

function nodeIds(nodes: RoleEditorPermissionNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...nodeIds(node.children ?? [])]);
}

function unregisterStudioPages(): void {
  for (const { handler } of getRegisteredRouteHandlers()) {
    const { pageInfo } = GetMetadata(handler.controller, PageMetadata);
    if (pageInfo?.fullSlug.startsWith("/studio")) {
      pageInterfaceInternal.RegisterPage.unregister(pageInfo);
    }
  }
}

/** Every staging route with a request it takes, so a check reaches each one. */
const ROUTES = [
  { method: "get", url: API },
  { method: "get", url: `${API}/${MOCKUP}` },
  { method: "get", url: `${API}/${MOCKUP}/images/${WEBP_DIGEST}` },
  {
    method: "put",
    url: `${API}/${MOCKUP}/comments/comment-1`,
    body: { page: "sale", x: 10, y: 20, text: "Hi" },
  },
  { method: "delete", url: `${API}/${MOCKUP}/comments/comment-1` },
  {
    method: "put",
    url: `${API}/${MOCKUP}/replies/reply-0001`,
    body: { comment: "c-earlier", text: "Thanks" },
  },
  {
    method: "put",
    url: `${API}/${MOCKUP}/answers/${OPEN_QUESTION}`,
    body: { text: "Anna" },
  },
] as const;

/** Serves the staging Studio around a describe, on the mockup deployed afresh at version 2 for each test, from the folder `served.dir`. */
function serveStagingStudio() {
  const served = { dir: "" };
  before(async () => {
    served.dir = await mkdtemp(join(tmpdir(), "dms-studio-staging-"));
    startStagingStudio(served.dir);
  });
  after(async () => {
    endStagingStudio();
    unregisterStudioPages();
    UnregisterPermission(STUDIO_PERMISSION_ID);
    await rm(served.dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await resetDatabase();
    await rm(join(served.dir, MOCKUP), { recursive: true, force: true });
    await writeMockup(served.dir, 2);
  });
  return served;
}

describe("[integration] the Studio on a staging, who reaches it", () => {
  serveStagingStudio();

  it("refuses every staging route to a member whose role lacks the permission, and to a caller with no session (fails when a route skips the check)", async () => {
    const member = await memberHolding([]);
    for (const { method, url, ...rest } of ROUTES) {
      const body = "body" in rest ? rest.body : undefined;
      const refused = await member.request({ method, url, data: body });
      expect(refused.status, `${method} ${url}`).to.equal(HTTP_FORBIDDEN);
      const anonymous = await createClient().request({
        method,
        url,
        data: body,
      });
      expect(anonymous.status, `${method} ${url}`).to.equal(HTTP_UNAUTHORIZED);
    }
  });

  it("opens the Studio's pages to a member holding the permission alone, and offers it in the Roles editor (fails when the pages stay the platform owner's)", async () => {
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);
    const other = await memberHolding([]);
    for (const slug of ["/studio", "/studio/:name"]) {
      const layout = pageRoutePath(slug, "/pagelayout");
      expect((await reader.get(layout)).status, slug).to.equal(HTTP_OK);
      expect((await other.get(layout)).status, slug).to.equal(HTTP_FORBIDDEN);
    }
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    const tree = await owner.get<RoleEditorPermissionNode[]>(EDITOR_TREE);
    expect(nodeIds(tree.data)).to.include(STUDIO_PERMISSION_ID);
  });

  it("serves none of the development Studio's routes, so none writes the mockup's files (fails when the staging registers them)", async () => {
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    for (const [method, url] of [
      ["get", "/api/mockup"],
      ["get", `/api/mockup/${MOCKUP}/annotations`],
      ["get", `/api/mockup/${MOCKUP}/questions`],
      ["put", `/api/mockup/${MOCKUP}/spec`],
      ["post", `/api/mockup/${MOCKUP}/annotations`],
      ["put", `/api/mockup/${MOCKUP}/staging/images/${WEBP_DIGEST}`],
    ] as const) {
      const answer = await owner.request({ method, url, data: {} });
      expect(answer.status, `${method} ${url}`).to.equal(HTTP_NOT_FOUND);
    }
  });
});

describe("[integration] the Studio on a staging, what it answers", () => {
  const served = serveStagingStudio();

  it("answers no team comment, draft question, reply not sent or key outside the customer file (fails when a response reads the mockup's own files, or the published file unfiltered)", async () => {
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);
    const mockup = await reader.get<PublishedMockup>(`${API}/${MOCKUP}`);
    const answers = [
      await reader.get(API),
      mockup,
      await reader.get(`${API}/${MOCKUP}/images/${WEBP_DIGEST}`, {
        responseType: "text",
      }),
    ];
    for (const answer of answers) {
      expect(answer.status).to.equal(HTTP_OK);
      const body = JSON.stringify(answer.data);
      for (const hidden of [
        TEAM_COMMENT,
        DRAFT_QUESTION,
        UNSENT_REPLY,
        EXTRA_KEY,
      ]) {
        expect(body, answer.config.url).to.not.include(hidden);
      }
    }
    const { file } = mockup.data;
    expect(file.questions.map(({ id }) => id)).to.deep.equal([
      OPEN_QUESTION,
      2,
    ]);
    expect(file.conversations[0]?.messages[1]).to.deep.equal({
      from: "team",
      text: "Fixed in this version",
      outcome: "fixed",
    });
  });

  it("shows another member's comment read only, keeps it through a new deployment of the mockup with the version it was written on, and refuses its edit (fails when comments live with the deployed files, or anyone edits anyone's)", async () => {
    const writer = await memberHolding([STUDIO_PERMISSION_ID]);
    const other = await memberHolding([STUDIO_PERMISSION_ID]);
    await writer.put(`${API}/${MOCKUP}/comments/comment-1`, {
      page: "sale",
      x: 1,
      y: 2,
      text: "Version two comment",
    });

    await rm(join(served.dir, MOCKUP), { recursive: true, force: true });
    await writeMockup(served.dir, 3);

    const read = await other.get(`${API}/${MOCKUP}`);
    expect(read.data.file.version).to.equal(3);
    expect(read.data.feedback).to.have.length(1);
    expect(read.data.feedback[0]).to.include({
      id: "comment-1",
      text: "Version two comment",
      version: 2,
      mine: false,
    });
    const edit = await other.put(`${API}/${MOCKUP}/comments/comment-1`, {
      page: "sale",
      x: 1,
      y: 2,
      text: "Rewritten by someone else",
    });
    expect(edit.status).to.equal(HTTP_NOT_FOUND);
    expect(
      (await other.delete(`${API}/${MOCKUP}/comments/comment-1`)).status,
    ).to.equal(HTTP_NOT_FOUND);
    const mine = await writer.get(`${API}/${MOCKUP}`);
    expect(mine.data.feedback[0]).to.include({ mine: true });
  });

  it("refuses a comment on a page the published file lacks, and an answer to a question that is not open (fails when a write trusts what the browser names)", async () => {
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);
    const offPage = await reader.put(`${API}/${MOCKUP}/comments/comment-9`, {
      page: "checkout",
      x: 1,
      y: 1,
      text: "Where is this?",
    });
    const answered = await reader.put(`${API}/${MOCKUP}/answers/2`, {
      text: "Again",
    });
    const draft = await reader.put(`${API}/${MOCKUP}/answers/3`, {
      text: "Peeking",
    });
    expect([offPage.status, answered.status, draft.status]).to.deep.equal([
      HTTP_NOT_FOUND,
      HTTP_NOT_FOUND,
      HTTP_NOT_FOUND,
    ]);
    expect(
      await GetModel(MockupFeedbackModel).listMockup(MOCKUP),
    ).to.deep.equal([]);
  });
});

describe("[integration] the Studio on a staging, what it keeps", () => {
  const served = serveStagingStudio();

  it("keeps each comment, reply and answer in the database with its id, its page and state and its version, and changes no file of the mockup (fails when they are written to the mockup's folder, forget their version, or an answer refuses a question id as the Studio writes it)", async () => {
    const before = await snapshot(served.dir);
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);

    const comment = await reader.put(`${API}/${MOCKUP}/comments/comment-1`, {
      page: "sale~refused",
      x: 120,
      y: 340,
      text: "The refused card needs a retry button",
    });
    const reply = await reader.put(`${API}/${MOCKUP}/replies/reply-0001`, {
      comment: "c-earlier",
      text: "Confirmed, thanks",
    });
    const answer = await reader.put(
      `${API}/${MOCKUP}/answers/${OPEN_QUESTION}`,
      {
        text: "The shop manager",
      },
    );

    expect([comment.status, reply.status, answer.status]).to.deep.equal([
      HTTP_OK,
      HTTP_OK,
      HTTP_OK,
    ]);
    expect(await snapshot(served.dir)).to.deep.equal(before);
    const rows = await GetModel(MockupFeedbackModel).listMockup(MOCKUP);
    expect(
      rows.map(({ _id, kind, page, comment: on, question, version }) => ({
        _id: kind === "answer" ? "answer" : _id,
        kind,
        page,
        comment: on,
        question,
        version,
      })),
    ).to.deep.equal([
      {
        _id: "comment-1",
        kind: "comment",
        page: "sale~refused",
        comment: undefined,
        question: undefined,
        version: 2,
      },
      {
        _id: "reply-0001",
        kind: "reply",
        page: undefined,
        comment: "c-earlier",
        question: undefined,
        version: 2,
      },
      {
        _id: "answer",
        kind: "answer",
        page: undefined,
        comment: undefined,
        question: OPEN_QUESTION,
        version: 2,
      },
    ]);
  });

  it("keeps one answer per member and question when two saves of it arrive at once (fails when a save looks the answer up before it inserts one)", async () => {
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);
    const url = `${API}/${MOCKUP}/answers/${OPEN_QUESTION}`;
    const saves = await Promise.all(
      ["The shop manager", "The shop manager, or the owner"].map((text) =>
        reader.put(url, { text }),
      ),
    );
    expect(saves.map(({ status }) => status)).to.deep.equal([HTTP_OK, HTTP_OK]);
    const rows = await GetModel(MockupFeedbackModel).listMockup(MOCKUP);
    expect(rows.map(({ kind }) => kind)).to.deep.equal(["answer"]);
  });
});
