import type { customerHtml } from "../../layers/dms-ui/app/entries/customer-file/customerHtml";
import type { StagingFeedback } from "../../layers/dms-ui/app/entries/customer-file/customerStaging";
import { customerTexts } from "../../layers/dms-ui/app/entries/customer-file/customerTexts";

export const AT = "2026-12-31T10:00:00.000Z";

export const FILE: Parameters<typeof customerHtml>[0] = {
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

export const feedback = (entry: Partial<StagingFeedback>): StagingFeedback => ({
  id: "entry-0001",
  kind: "comment",
  text: "",
  at: AT,
  author: "",
  mine: false,
  ...entry,
});

export const FEEDBACK = [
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
