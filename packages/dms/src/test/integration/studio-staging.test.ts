import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { MockupFeedbackModel } from "../../db";
import {
  historyDirectory,
  keepPicture,
  readIdentifiedVersions,
  versionDigest,
} from "../../mockup";
import {
  type StagingMockup,
  type StagingVersionView,
  STUDIO_PERMISSION_ID,
} from "../../mockup/staging";
import type { RoleEditorPermissionNode } from "../../pages/permissions";
import { authorizedClient, memberHolding, registerUser } from "../helpers/auth";
import { createClient } from "../helpers/http";
import { nameOf } from "../helpers/mockup-history";
import {
  API,
  DRAFT_QUESTION,
  EXTRA_KEY,
  MOCKUP,
  OPEN_QUESTION,
  ROUTES,
  serveStagingStudio,
  PROPOSED_REPLY,
  TEAM_COMMENT,
  VERSION_SUMMARY,
  WEBP_DIGEST,
  writeMockup,
} from "../helpers/studio-staging";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const EDITOR_TREE = pageRoutePath("/settings/workspace/roles", "/editor-tree");

function nodeIds(nodes: RoleEditorPermissionNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...nodeIds(node.children ?? [])]);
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

  it("refuses a member whose role lacks the permission before it reads the body of a write, however broken (fails when the body is parsed before the check)", async () => {
    const member = await memberHolding([]);
    for (const { method, url } of ROUTES.filter((route) => "body" in route)) {
      const refused = await member.request({
        method,
        url,
        data: "{ not json",
        headers: { "Content-Type": "application/json" },
      });
      expect(refused.status, `${method} ${url}`).to.equal(HTTP_FORBIDDEN);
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
      ["get", `/api/mockup/${MOCKUP}/history`],
      ["get", `/api/mockup/${MOCKUP}/staging/connection`],
      ["put", `/api/mockup/${MOCKUP}/staging/connection`],
      ["post", `/api/mockup/${MOCKUP}/staging/connection/secret`],
    ] as const) {
      const answer = await owner.request({ method, url, data: {} });
      expect(answer.status, `${method} ${url}`).to.equal(HTTP_NOT_FOUND);
    }
  });
});

describe("[integration] the Studio on a staging, what it answers", () => {
  const served = serveStagingStudio();

  it("answers no team comment, draft question, proposed reply, version summary or author, or key outside a view (fails when a response reads the mockup's files unfiltered)", async () => {
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);
    const mockup = await reader.get<StagingMockup>(`${API}/${MOCKUP}`);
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
        PROPOSED_REPLY,
        VERSION_SUMMARY,
        EXTRA_KEY,
        '"by":',
        '"summary":',
      ]) {
        expect(body, answer.config.url).to.not.include(hidden);
      }
    }
    const { file } = mockup.data;
    expect(file.version).to.equal(2);
    expect(file.title).to.equal("Kora 2");
    expect(file.versions).to.deep.equal([
      { number: 1, at: "2026-12-01T00:00:00.000Z", drawn: false },
    ]);
    expect(file.questions.map(({ id }) => id)).to.have.members([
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

    const read = await other.get<StagingMockup>(`${API}/${MOCKUP}`);
    expect(read.data.file.version).to.equal(3);
    expect(
      read.data.file.versions.map(({ number, drawn }) => [number, drawn]),
    ).to.deep.equal([
      [2, true],
      [1, false],
    ]);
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

  it("refuses a comment on a page the version shown lacks, and an answer to a question that is not open (fails when a write trusts what the browser names)", async () => {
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
      await GetModel(MockupFeedbackModel, DEFAULT_TENANT_ID).listMockup(MOCKUP),
    ).to.deep.equal([]);
  });
});

describe("[integration] the Studio on a staging, a file that does not read", () => {
  const served = serveStagingStudio();

  it("lists the mockups and shows one whose comments file a merge conflict broke without its conversations, naming no server path (fails when one broken file answers 500 for every mockup)", async () => {
    const file = join(served.dir, MOCKUP, "annotations.json");
    const text = await readFile(file, "utf8");
    await writeFile(
      file,
      `<<<<<<< HEAD\n${text}\n=======\n${text}\n>>>>>>> other\n`,
    );
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);

    const list = await reader.get<{ mockups: { name: string }[] }>(API);
    const mockup = await reader.get<StagingMockup>(`${API}/${MOCKUP}`);

    expect([list.status, mockup.status]).to.deep.equal([HTTP_OK, HTTP_OK]);
    expect(list.data.mockups.map(({ name }) => name)).to.deep.equal([MOCKUP]);
    expect(mockup.data.file.conversations).to.deep.equal([]);
    expect(JSON.stringify([list.data, mockup.data])).to.not.include(served.dir);
  });
});

describe("[integration] the Studio on a staging, an older version", () => {
  const served = serveStagingStudio();

  it("shows an older version from its own view when it is picked, with the pages, titles and flows it had, and nothing for one without a view (fails when an older version shows today's pages under today's titles, or the staging has no read of one version)", async () => {
    await rm(join(served.dir, MOCKUP), { recursive: true, force: true });
    await writeMockup(served.dir, 3);
    const folder = historyDirectory(served.dir, nameOf(MOCKUP));
    const kept = await keepPicture(
      folder,
      Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 older", "latin1"),
    );
    if (!kept) throw new Error("the picture was not kept");
    const older: string = kept;
    const versions = await readIdentifiedVersions(served.dir, nameOf(MOCKUP));
    const pictured = (id: string, title: string, digest: string) => ({
      id,
      title,
      picture: { thumbnail: digest, full: digest, height: 800 },
    });
    const flow = (title: string, pages: string[]) => ({
      id: "buy",
      role: "Customer",
      chapter: "Buying",
      title,
      steps: pages.map((page) => ({ page, text: `On ${page}` })),
    });
    const draw = async (
      seq: number,
      pages: ReturnType<typeof pictured>[],
      flows: ReturnType<typeof flow>[],
    ) => {
      const entry = versions.find(({ version }) => version.seq === seq);
      if (!entry) throw new Error(`no version ${seq}`);
      await writeFile(
        join(folder, "views", `${entry.id}.json`),
        JSON.stringify({
          id: entry.id,
          content: versionDigest(entry.version),
          at: entry.version.at,
          title: `Kora ${seq}`,
          pages,
          diagram: { frames: [], sections: [], arrows: [] },
          spaces: [],
          flows,
          keys: {},
        }),
      );
    };
    await draw(
      2,
      [pictured("sale", "Sale", older), pictured("refund", "Refund", older)],
      [flow("Buy and refund", ["sale", "refund"])],
    );
    await draw(
      3,
      [pictured("sale", "Checkout", WEBP_DIGEST)],
      [flow("Buy", ["sale"])],
    );
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);

    const shown = await reader.get<StagingMockup>(`${API}/${MOCKUP}`);
    const two = await reader.get<{ version: StagingVersionView }>(
      `${API}/${MOCKUP}/versions/2`,
    );
    const status = async (url: string) =>
      (await reader.get(url, { responseType: "text" })).status;

    expect(two.status).to.equal(HTTP_OK);
    const { version } = two.data;
    expect({
      keys: Object.keys(version).sort(),
      title: version.title,
      pages: version.pages.map(({ id, title }) => [id, title]),
      flows: version.flows.map(({ title, steps }) => [
        title,
        steps.map(({ page }) => page),
      ]),
    }).to.deep.equal({
      keys: ["at", "diagram", "flows", "number", "pages", "spaces", "title"],
      title: "Kora 2",
      pages: [
        ["sale", "Sale"],
        ["refund", "Refund"],
      ],
      flows: [["Buy and refund", ["sale", "refund"]]],
    });
    expect(
      shown.data.file.pages.map(({ id, title }) => [id, title]),
    ).to.deep.equal([["sale", "Checkout"]]);
    expect(
      shown.data.file.versions.map(({ number, drawn }) => [number, drawn]),
    ).to.deep.equal([
      [2, true],
      [1, false],
    ]);
    expect(JSON.stringify(shown.data)).to.not.include("Refund");
    expect(
      await Promise.all(
        ["1", "3", "4", "02"].map((number) =>
          status(`${API}/${MOCKUP}/versions/${number}`),
        ),
      ),
    ).to.deep.equal([
      HTTP_NOT_FOUND,
      HTTP_NOT_FOUND,
      HTTP_NOT_FOUND,
      HTTP_NOT_FOUND,
    ]);
    expect(
      await Promise.all(
        [older, "f".repeat(40)].map((digest) =>
          status(`${API}/${MOCKUP}/images/${digest}`),
        ),
      ),
    ).to.deep.equal([HTTP_OK, HTTP_NOT_FOUND]);
  });
});
