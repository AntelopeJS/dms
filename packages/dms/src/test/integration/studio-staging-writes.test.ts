import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { MockupFeedbackModel } from "../../db";
import {
  MAX_FEEDBACK_PER_MEMBER,
  type StagingMockup,
  type StagingSummary,
  STUDIO_PERMISSION_ID,
} from "../../mockup/staging";
import {
  authorizedClient,
  memberHolding,
  registerMemberHolding,
} from "../helpers/auth";
import { clientOf, freshTenantId, newMember } from "../helpers/data-tools";
import {
  API,
  MOCKUP,
  OPEN_QUESTION,
  serveStagingStudio,
  snapshot,
} from "../helpers/studio-staging";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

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
    const rows = await GetModel(
      MockupFeedbackModel,
      DEFAULT_TENANT_ID,
    ).listMockup(MOCKUP);
    expect(
      rows.map(({ key, kind, page, comment: on, question, version }) => ({
        key: kind === "answer" ? "answer" : key,
        kind,
        page,
        comment: on,
        question,
        version,
      })),
    ).to.deep.equal([
      {
        key: "comment-1",
        kind: "comment",
        page: "sale~refused",
        comment: undefined,
        question: undefined,
        version: 2,
      },
      {
        key: "reply-0001",
        kind: "reply",
        page: undefined,
        comment: "c-earlier",
        question: undefined,
        version: 2,
      },
      {
        key: "answer",
        kind: "answer",
        page: undefined,
        comment: undefined,
        question: OPEN_QUESTION,
        version: 2,
      },
    ]);
  });

  it("keeps each workspace's words to its own members, and deletes them with that workspace alone (fails when a member reads another workspace's comments, or a workspace's deletion leaves them or takes another's)", async () => {
    const gone = await newMember(freshTenantId("gone"), [STUDIO_PERMISSION_ID]);
    const kept = await newMember(freshTenantId("kept"), [STUDIO_PERMISSION_ID]);
    for (const [person, text] of [
      [gone, "From the workspace deleted"],
      [kept, "From the workspace kept"],
    ] as const) {
      const written = await clientOf(person).put(
        `${API}/${MOCKUP}/comments/comment-1`,
        { page: "sale", x: 1, y: 2, text },
      );
      expect(written.status).to.equal(HTTP_OK);
    }
    const read = await clientOf(kept).get<StagingMockup>(`${API}/${MOCKUP}`);
    expect(
      read.data.feedback.map(({ text, mine }) => ({ text, mine })),
    ).to.deep.equal([{ text: "From the workspace kept", mine: true }]);
    const listed = await clientOf(kept).get<{ mockups: StagingSummary[] }>(API);
    expect(listed.data.mockups[0]?.comments).to.equal(1);

    await ExecuteHooks(Hook.TENANT_DELETED, gone.tenantId);
    const rowsOf = async (tenant: string) =>
      (await GetModel(MockupFeedbackModel, tenant).listMockup(MOCKUP)).map(
        ({ text }) => text,
      );
    expect(await rowsOf(gone.tenantId)).to.deep.equal([]);
    expect(await rowsOf(kept.tenantId)).to.deep.equal([
      "From the workspace kept",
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
    const rows = await GetModel(
      MockupFeedbackModel,
      DEFAULT_TENANT_ID,
    ).listMockup(MOCKUP);
    expect(rows.map(({ kind }) => kind)).to.deep.equal(["answer"]);
  });
});

describe("[integration] the Studio on a staging, how members write together", () => {
  serveStagingStudio();

  it("lets a member reply to another member's comment written on the staging, shows the reply to every member, and deletes it with that comment (fails when a reply needs a conversation of the version shown, or outlives its comment)", async () => {
    const [customer, team, third] = await Promise.all(
      [1, 2, 3].map(() => memberHolding([STUDIO_PERMISSION_ID])),
    );
    await customer.put(`${API}/${MOCKUP}/comments/comment-1`, {
      page: "sale",
      x: 1,
      y: 2,
      text: "Can the total show the VAT?",
    });
    const reply = await team.put(`${API}/${MOCKUP}/replies/reply-0002`, {
      comment: "comment-1",
      text: "Yes, in the next version",
    });
    const stray = await team.put(`${API}/${MOCKUP}/replies/reply-0003`, {
      comment: "comment-9",
      text: "On nothing",
    });
    expect([reply.status, stray.status]).to.deep.equal([
      HTTP_OK,
      HTTP_NOT_FOUND,
    ]);
    const read = await third.get<StagingMockup>(`${API}/${MOCKUP}`);
    expect(
      read.data.feedback.map(({ kind, text, comment, mine }) => ({
        kind,
        text,
        comment,
        mine,
      })),
    ).to.deep.equal([
      {
        kind: "comment",
        text: "Can the total show the VAT?",
        comment: undefined,
        mine: false,
      },
      {
        kind: "reply",
        text: "Yes, in the next version",
        comment: "comment-1",
        mine: false,
      },
    ]);

    const removed = await customer.delete(
      `${API}/${MOCKUP}/comments/comment-1`,
    );
    expect(removed.status).to.equal(HTTP_OK);
    expect(
      await GetModel(MockupFeedbackModel, DEFAULT_TENANT_ID).listMockup(MOCKUP),
    ).to.deep.equal([]);
  });

  it("answers a 404, never a 500, to the second of two members who write the same new id at once (fails when the lost insert race surfaces as a server error)", async () => {
    const writers = await Promise.all(
      [1, 2].map(() => memberHolding([STUDIO_PERMISSION_ID])),
    );
    const writes = await Promise.all(
      writers.map((writer, at) =>
        writer.put(`${API}/${MOCKUP}/comments/comment-7`, {
          page: "sale",
          x: 1,
          y: 1,
          text: `Writer ${at}`,
        }),
      ),
    );
    expect(
      writes.map(({ status }) => status).sort((left, right) => left - right),
    ).to.deep.equal([HTTP_OK, HTTP_NOT_FOUND]);
  });

  it("refuses a member's new comment with a 409 once they wrote the most a member may on the mockup, and still takes their edits (fails when one member can fill the table)", async () => {
    const member = await registerMemberHolding([STUDIO_PERMISSION_ID]);
    const reader = authorizedClient(member.accessToken);
    const at = new Date();
    await GetModel(MockupFeedbackModel, DEFAULT_TENANT_ID).insert(
      Array.from({ length: MAX_FEEDBACK_PER_MEMBER }, (_, index) => ({
        _id: `filler-${index}`,
        key: `filler-${index}`,
        mockup: MOCKUP,
        kind: "comment" as const,
        userId: member.userId,
        text: "Filler",
        page: "sale",
        x: 0,
        y: 0,
        createdAt: at,
        updatedAt: at,
      })),
    );
    const edit = await reader.put(`${API}/${MOCKUP}/comments/comment-1`, {
      page: "sale",
      x: 1,
      y: 1,
      text: "One more",
    });
    expect(edit.status).to.equal(HTTP_CONFLICT);
    const other = await memberHolding([STUDIO_PERMISSION_ID]);
    const theirs = await other.put(`${API}/${MOCKUP}/comments/comment-2`, {
      page: "sale",
      x: 1,
      y: 1,
      text: "Another member still writes",
    });
    expect(theirs.status).to.equal(HTTP_OK);
  });
});

describe("[integration] the Studio on a staging, what one member cannot take from another", () => {
  serveStagingStudio();

  it("keeps every member's replies on a conversation of the version shown when another member writes a comment under its id and deletes it (fails when a comment takes a conversation's id, or its deletion takes the conversation's replies)", async () => {
    const [team, intruder] = await Promise.all(
      [1, 2].map(() => memberHolding([STUDIO_PERMISSION_ID])),
    );
    await team.put(`${API}/${MOCKUP}/replies/reply-0010`, {
      comment: "c-earlier",
      text: "We keep both",
    });
    const taken = await intruder.put(`${API}/${MOCKUP}/comments/c-earlier`, {
      page: "sale",
      x: 1,
      y: 1,
      text: "Posing as the customer",
    });
    const removed = await intruder.delete(
      `${API}/${MOCKUP}/comments/c-earlier`,
    );
    expect([taken.status, removed.status]).to.deep.equal([
      HTTP_NOT_FOUND,
      HTTP_NOT_FOUND,
    ]);
    const read = await team.get<StagingMockup>(`${API}/${MOCKUP}`);
    expect(
      read.data.feedback.map(({ kind, comment }) => ({ kind, comment })),
    ).to.deep.equal([{ kind: "reply", comment: "c-earlier" }]);
  });

  it("lets a member answer a question again after they cleared their answer, whatever id another member writes a comment under (fails when an answer's key is an id a comment can take)", async () => {
    const [answering, other] = await Promise.all(
      [1, 2].map(() => memberHolding([STUDIO_PERMISSION_ID])),
    );
    const answerAt = `${API}/${MOCKUP}/answers/${OPEN_QUESTION}`;
    await answering.put(answerAt, { text: "The manager" });
    const read = await other.get<StagingMockup>(`${API}/${MOCKUP}`);
    const shown = read.data.feedback.find(({ kind }) => kind === "answer");
    await answering.put(answerAt, { text: "" });
    await other.put(`${API}/${MOCKUP}/comments/${shown?.id ?? ""}`, {
      page: "sale",
      x: 1,
      y: 1,
      text: "Under the answer's id",
    });
    const again = await answering.put(answerAt, { text: "The director" });
    expect(again.status).to.equal(HTTP_OK);
  });

  it("names no member by their email, which an account signed up without a name bears as its name (fails when the author is the account's name whatever it holds)", async () => {
    const writer = await registerMemberHolding([STUDIO_PERMISSION_ID]);
    const users = GetModel(UserModel);
    const account = await users.get(writer.userId);
    await users.update(writer.userId, { name: account?.email ?? "" });
    await authorizedClient(writer.accessToken).put(
      `${API}/${MOCKUP}/comments/comment-3`,
      { page: "sale", x: 1, y: 1, text: "Signed up with an address only" },
    );
    const reader = await memberHolding([STUDIO_PERMISSION_ID]);
    const read = await reader.get<StagingMockup>(`${API}/${MOCKUP}`);
    expect(read.data.feedback.map(({ author }) => author)).to.deep.equal([""]);
  });
});
