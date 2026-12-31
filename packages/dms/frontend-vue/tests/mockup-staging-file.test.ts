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
];

let file: CustomerFileWindow | undefined;

afterEach(() => {
  file?.close();
  document.body.replaceChildren();
  localStorage.clear();
});

describe("the staging Studio's saves", () => {
  it("write each entry new or changed, delete a comment gone, and take a reply or an answer back by writing it empty, on its own conversation (fails when a removal is dropped, an unchanged entry is written again, or a reply is taken back without its conversation)", () => {
    const saved = savedOf(liveOf(FEEDBACK));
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
    const replies = savedListOf("answers", []);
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

describe("a file shown live on the staging Studio", () => {
  it("shows another member's comment under their name with no field to edit it, starts with the member's own words, and hands the Studio their comments whole as they write, with nothing kept in the browser (fails when another member's comment is editable, the member's words do not come back, or a change stays in the browser)", async () => {
    const posted: JsonValue[] = [];
    const onMessage = (event: MessageEvent<JsonValue>) =>
      posted.push(event.data);
    addEventListener("message", onMessage);
    file = await openCustomerFile(
      customerHtml(FILE, new Map(), viewer, liveOf(FEEDBACK)),
    );

    const theirs = file.find('[data-entry="theirs-001"]');
    expect(theirs?.textContent).toContain("Their comment");
    expect(theirs?.textContent).toContain("Ana");
    expect(theirs?.querySelector("textarea")).toBeNull();
    expect(file.comments()).toEqual(["My comment"]);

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
    expect(saves().at(-1)).toMatchObject({
      list: "comments",
      entries: [{ id: "mine-0001", text: "My comment, rewritten" }],
    });
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
