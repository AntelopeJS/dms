// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import viewer from "virtual:dms-customer-file";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { customerHtml } from "../layers/dms-ui/app/entries/customer-file/customerHtml";
import { parseLiveRequest } from "../layers/dms-ui/app/entries/customer-file/customerLive";
import {
  liveOf,
  savedListOf,
  savedOf,
  type StagingFeedback,
  stagingSaves,
} from "../layers/dms-ui/app/entries/customer-file/customerStaging";
import { customerTexts } from "../layers/dms-ui/app/entries/customer-file/customerTexts";
import {
  type CustomerFileWindow,
  openCustomerFile,
} from "./helpers/customer-file";

const AT = "2026-12-31T10:00:00.000Z";

const FILE: Parameters<typeof customerHtml>[0] = {
  id: "staging",
  mockup: "demo",
  title: "Demo",
  locale: "en",
  replyTo: "",
  exportedOn: "31 December 2026",
  version: 3,
  pages: [{ id: "leads", title: "Leads" }],
  diagram: {
    frames: [{ id: "leads", rect: { x: 0, y: 0, width: 1280, height: 800 } }],
    sections: [],
    arrows: [],
  },
  spaces: [],
  flows: [],
  questions: [
    { id: 1_798_756_648_367, number: "1", text: "Who signs?", status: "open" },
  ],
  versions: [],
  conversations: [
    {
      id: "conversation-1",
      page: "leads",
      messages: [
        { from: "customer", text: "Sort by city" },
        { from: "team", text: "Done", outcome: "fixed" },
      ],
    },
  ],
  texts: customerTexts((key) => key),
};

const feedback = (entry: Partial<StagingFeedback>): StagingFeedback => ({
  id: "entry-0001",
  kind: "comment",
  text: "",
  at: AT,
  author: "",
  mine: false,
  ...entry,
});

const FEEDBACK = [
  feedback({
    id: "theirs-001",
    page: "leads",
    x: 100,
    y: 200,
    text: "Their comment",
    author: "Ana",
  }),
  feedback({
    id: "mine-0001",
    page: "leads",
    x: 300,
    y: 400,
    text: "My comment",
    author: "Claire",
    mine: true,
  }),
  feedback({
    id: "reply-0001",
    kind: "reply",
    comment: "conversation-1",
    text: "Thanks",
    author: "Claire",
    mine: true,
  }),
  feedback({
    id: "answer-001",
    kind: "answer",
    question: 1_798_756_648_367,
    text: "The manager",
    author: "Claire",
    mine: true,
  }),
  feedback({
    id: "mine-rep1",
    kind: "reply",
    comment: "theirs-001",
    text: "Agreed",
    author: "Claire",
    mine: true,
  }),
  feedback({
    id: "bruno-001",
    kind: "reply",
    comment: "mine-0001",
    text: "We add it in the next version",
    author: "Bruno",
  }),
  feedback({
    id: "gone-0001",
    page: "refunds",
    text: "On a page this file no longer has",
    mine: true,
  }),
  feedback({
    id: "gone-0002",
    kind: "reply",
    comment: "conversation-0",
    text: "On a conversation this file no longer has",
    mine: true,
  }),
  feedback({
    id: "gone-0003",
    kind: "answer",
    question: 2,
    text: "To a question no longer open",
    mine: true,
  }),
];

let file: CustomerFileWindow | undefined;

afterEach(() => {
  file?.close();
  document.body.replaceChildren();
  localStorage.clear();
});

describe("the staging Studio's saves", () => {
  it("write each entry new or changed, delete a comment gone, take a reply or an answer back by writing it empty, on its own conversation, and leave alone the words on a page, conversation or question the file no longer shows (fails when a removal is dropped, an unchanged entry is written again, a reply is taken back without its conversation, or words the file hides are deleted)", () => {
    const saved = savedOf(liveOf(FEEDBACK, FILE));
    const comments = savedListOf("comments", [
      {
        id: "mine-0001",
        page: "leads",
        x: 300,
        y: 400,
        text: "My comment",
        at: AT,
      },
      { id: "new-00001", page: "leads", x: 5, y: 6, text: "New one", at: AT },
    ]);
    const replies = savedListOf("answers", [
      { id: "mine-rep1", comment: "theirs-001", text: "Agreed", at: AT },
    ]);
    const answers = savedListOf("questions", [
      { question: 1_798_756_648_367, text: "The director", at: AT },
    ]);

    expect(stagingSaves(saved.comments, comments)).toEqual([
      {
        key: "new-00001",
        method: "PUT",
        path: "/comments/new-00001",
        body: { page: "leads", x: 5, y: 6, text: "New one" },
      },
    ]);
    expect(stagingSaves(saved.answers, replies)).toEqual([
      {
        key: "reply-0001",
        method: "PUT",
        path: "/replies/reply-0001",
        body: { comment: "conversation-1", text: "" },
      },
    ]);
    expect(stagingSaves(saved.questions, answers)).toEqual([
      {
        key: "1798756648367",
        method: "PUT",
        path: "/answers/1798756648367",
        body: { text: "The director" },
      },
    ]);
    expect(stagingSaves(saved.comments, new Map())).toEqual([
      { key: "mine-0001", method: "DELETE", path: "/comments/mine-0001" },
    ]);
  });
});

describe("the words a file shows live", () => {
  it("shows a comment only in a file of the space it was written in, or of every space when it was, and the replies on it with it (fails when a comment written in one space's file shows in a file of every space, or a reply outlives its hidden comment)", () => {
    const words = [
      feedback({ id: "every-0001", page: "leads" }),
      feedback({ id: "space-0001", page: "leads", space: "counter" }),
      feedback({ id: "reply-0001", kind: "reply", comment: "space-0001" }),
    ];
    const shown = (space?: { id: string; title: string }) => {
      const live = liveOf(words, { ...FILE, ...(space && { space }) });
      return [
        ...live.others.comments.map(({ id }) => id),
        ...live.others.replies.map(({ id }) => id),
      ];
    };

    expect(shown()).toEqual(["every-0001"]);
    expect(shown({ id: "counter", title: "Counter" })).toEqual([
      "space-0001",
      "reply-0001",
    ]);
  });
});

describe("a file shown live on the staging Studio", () => {
  it("shows another member's comment under their name with no field to edit it, starts with the member's own words and the replies on them, and hands the Studio their comments and their reply to another member's comment whole as they write, with nothing kept in the browser (fails when another member's comment is editable, cannot be answered, the member's words or the replies on them do not come back, or a change stays in the browser)", async () => {
    const posted: JsonValue[] = [];
    const onMessage = (event: MessageEvent<JsonValue>) =>
      posted.push(event.data);
    addEventListener("message", onMessage);
    file = await openCustomerFile(
      customerHtml(FILE, new Map(), viewer, liveOf(FEEDBACK, FILE)),
    );

    const theirs = file.find('[data-entry="theirs-001"]');
    expect(theirs?.textContent).toContain("Their comment");
    expect(theirs?.textContent).toContain("Ana");
    expect(theirs?.querySelector("textarea[data-comment]")).toBeNull();
    expect(file.comments()).toEqual(["My comment"]);
    const mine = file.find('[data-entry="mine-0001"]');
    expect(mine?.querySelector('[data-reply="bruno-001"]')?.textContent).toBe(
      "We add it in the next version",
    );
    expect(mine?.textContent).toContain("Bruno");

    expect(file.replies()).toEqual(["Agreed"]);
    file.find('textarea[data-answer="theirs-001"]')?.focus();
    await file.write("Agreed with Ana");

    const field = file.find('textarea[data-comment="mine-0001"]');
    field?.focus();
    await file.write("My comment, rewritten");

    const saves = () =>
      posted.flatMap((data) => {
        const request = parseLiveRequest(data);
        return request?.kind === "save" ? [request] : [];
      });
    await vi.waitFor(() => expect(saves()).not.toEqual([]));
    removeEventListener("message", onMessage);
    await vi.waitFor(() =>
      expect(saves().map(({ list }) => list)).toContain("comments"),
    );
    expect(saves().findLast(({ list }) => list === "comments")).toMatchObject({
      entries: [{ id: "mine-0001", text: "My comment, rewritten" }],
    });
    expect(saves().findLast(({ list }) => list === "answers")).toMatchObject({
      entries: [
        { id: "reply-0001", comment: "conversation-1", text: "Thanks" },
        { id: "mine-rep1", comment: "theirs-001", text: "Agreed with Ana" },
      ],
    });
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
