// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  type CustomerFileWindow,
  type CustomerStudio,
  mountCustomerStudio,
  openCustomerFile,
} from "./helpers/customer-file";
import { defined } from "./helpers/defined";
import { overviewPages } from "./helpers/mockup-overview";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import { annotation } from "./helpers/mockup-runtime";

const ADDRESS = "studio@example.com";
const instant: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);

type Flow = NonNullable<MockupState["flows"]>[number];

const step = (page: string, state?: string) => ({
  page,
  text: `On ${page}`,
  ...(state !== undefined && { state }),
});

const flowOf = (
  id: string,
  role: string,
  steps: Flow["steps"],
  extra: Partial<Flow> = {},
): Flow => ({
  id,
  role,
  chapter: `${role} work`,
  title: `Flow ${id}`,
  description: `What ${id} is for.`,
  steps,
  ...extra,
});

/**
 * Five pages over two spaces: p1, p2 and p4 at the counter, p3 and p5 on the
 * handheld; p2 has a state. Three flows: one at the counter with a branch,
 * one on the handheld, and one over both spaces.
 */
function shop(): Partial<MockupState> {
  const spaceOf = ["counter", "counter", "handheld", "counter", "handheld"];
  return {
    spaces: [
      { id: "counter", title: "Counter" },
      { id: "handheld", title: "Handheld" },
    ],
    pages: overviewPages(5).map((page, index) => ({
      ...page,
      space: spaceOf[index],
      ...(index === 1 && {
        states: [
          { name: "refused", title: "Card refused", tree: [], paths: {} },
        ],
      }),
    })),
    flows: [
      flowOf("sell", "Seller", [step("p1"), step("p2", "refused")], {
        rules: ["No invoice, no sale."],
        branches: [{ after: 1, when: "Cash", steps: [step("p4")] }],
      }),
      flowOf("receive", "Stock keeper", [step("p3"), step("p5")]),
      flowOf("return", "Seller", [step("p1"), step("p3")], {
        description: "",
      }),
    ],
  };
}

interface Question {
  id: number;
  number: string;
  text: string;
  status: "draft" | "open" | "to_process" | "answered";
  by: "team" | "ai";
  createdAt: string;
  detail?: string;
  addressee?: string;
  link?: { page: string } | { flow: string };
  answers?: { text: string; by: "customer"; at: string; question: string }[];
}

const question = (
  id: number,
  text: string,
  extra: Partial<Question> = {},
): Question => ({
  id,
  number: String(id),
  text,
  status: "open",
  by: "team",
  createdAt: "2026-12-20T10:00:00.000Z",
  ...extra,
});

/** An open question on a flow for Lucas, an AI draft, a question answered, and an open one on a page of the handheld alone. */
const QUESTIONS = [
  question(1, "Who signs a refund?", {
    addressee: "Lucas",
    detail: "The seller or the manager.",
    link: { flow: "sell" },
  }),
  question(2, "Draft the team never agreed to", { status: "draft", by: "ai" }),
  question(3, "Is there a cash limit?", {
    status: "answered",
    answers: [
      {
        text: "500 euros a day",
        by: "customer",
        at: "2026-12-22T10:00:00.000Z",
        question: "Is there a cash limit?",
      },
    ],
  }),
  question(4, "Which scanner do the stock keepers hold?", {
    link: { page: "p5" },
  }),
];

const sending = (
  at: string,
  pages: Record<string, string>,
  space?: string,
) => ({
  at,
  via: "customer-file" as const,
  ...(space !== undefined && { space }),
  pages,
});

/** A sending made once the pages were drawn ahead: the picture of each page, whose full image is `digest`, its thumbnail `<digest>t`. */
const drawnSending = (at: string, pages: Record<string, string>) => ({
  ...sending(
    at,
    Object.fromEntries(
      Object.entries(pages).map(([page, digest]) => [page, `${digest}t`]),
    ),
  ),
  pictures: Object.fromEntries(
    Object.entries(pages).map(([page, digest]) => [
      page,
      { thumbnail: `${digest}t`, full: digest, height: 900 },
    ]),
  ),
});

const version = (
  seq: number,
  sent?: (ReturnType<typeof sending> | ReturnType<typeof drawnSending>)[],
) => ({
  seq,
  at: "2026-12-01T10:00:00.000Z",
  by: "you" as const,
  summary: "",
  comments: 0,
  ...(sent && { sent }),
});

/** Version 4 is drawn and was sent once already; 3 went out twice, with p1 and the refused card the second time, whose pictures were drawn ahead; 2 never went out; 1 went out with p1 and p5, as PNGs. */
const HISTORY = [
  version(4, [sending("2026-12-28T10:00:00.000Z", { p1: "d4" })]),
  version(3, [
    sending("2026-12-10T10:00:00.000Z", { p1: "d0" }),
    drawnSending("2026-12-20T10:00:00.000Z", {
      p1: "d3",
      "p2~refused": "d3r",
    }),
  ]),
  version(2),
  version(1, [sending("2026-11-02T10:00:00.000Z", { p1: "d1", p5: "d1h" })]),
];

/** {@link HISTORY}, but 3 went out a third time and 2 a first time, each in a file of the Handheld space alone, with its page p5 and p1, which one of its flows steps on. */
const SPACES_HISTORY = HISTORY.map((entry) =>
  entry.seq === 3 || entry.seq === 2
    ? {
        ...entry,
        sent: [
          ...(entry.sent ?? []),
          sending(
            "2026-12-24T10:00:00.000Z",
            { p5: `d${entry.seq}h`, p1: `d${entry.seq}b` },
            "handheld",
          ),
        ],
      }
    : entry,
);

let studio: CustomerStudio;
let file: CustomerFileWindow;

afterEach(() => {
  studio.viewer.unmount();
  document.body.replaceChildren();
  clearMockupCaptures("demo");
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The words of the picture an image of the file shows. */
const pictureOf = (selector: string) => {
  const src = file.find(selector)?.getAttribute("src") ?? "";
  return atob(src.slice(src.indexOf(",") + 1));
};

const requestsTo = (url: string) =>
  studio.runtime.authFetch.mock.calls
    .filter(([called]) => called === url)
    .map(([, init]) => init?.body);

describe("the flows of a customer's file", () => {
  it("open on the first flow, list each by role, show its description over its rules, and a comment made on a step is the one All pages shows on that page and state (fails when a description is lost or an empty one leaves a line, the rules have no block to unfold or it opens by itself, a step opens another picture, or a comment counts twice or lands on the page without its state)", async () => {
    studio = await mountCustomerStudio({ state: shop() });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    const listed = file
      .findAll("[data-flow]")
      .map((entry) => entry.getAttribute("data-flow"));
    const shown = file
      .find("[data-flow-shown]")
      ?.getAttribute("data-flow-shown");
    const steps = file
      .findAll("[data-step]")
      .map((entry) => entry.getAttribute("data-page"));
    const head = () =>
      file
        .findAll(".cf-flow-head > *")
        .map((node) => `${node.tagName}: ${node.textContent}`);
    const described = head();
    const unfolded = () => file.find(".cf-flow-head details[open]") !== null;
    const atFirst = unfolded();
    await file.click(".cf-flow-head summary");
    const asked = unfolded();
    await file.click('[data-flow="return"]');
    const bare = head();
    await file.click('[data-flow="sell"]');
    const back = unfolded();

    await file.click('[data-step][data-page="p2~refused"]');
    await file.clickAt(400, 300);
    await file.write("Say why the card was refused");
    await file.press("Back to the flow");
    const onStep = file.find(
      '[data-step][data-page="p2~refused"] .cf-step-count',
    )?.textContent;

    await file.press("All pages");
    await file.click('[data-states="p2"]');
    await file.click('[data-state="p2~refused"]');
    const onState = file.findAll(".cf-pin").length;
    await file.press("Back to all pages");
    await file.open("p2");
    const onPage = file.findAll(".cf-pin").length;
    await file.press("Back to all pages");
    await file.open("p1");
    await file.clickAt(200, 200);
    await file.write("Bigger total");
    await file.press("Back to all pages");
    await file.press("Flows");
    const counts = ["sell", "return"].map(
      (flow) => file.find(`[data-flow="${flow}"] .cf-count-badge`)?.textContent,
    );
    await file.press("Send by email");
    await studio.paste(defined(file.mail()));

    expect(listed).toEqual(["sell", "return", "receive"]);
    expect(shown).toBe("sell");
    expect(steps).toEqual(["p1", "p2~refused", "p4"]);
    expect(described).toEqual([
      "H2: Flow sell",
      "P: What sell is for.",
      "UL: No invoice, no sale.",
      "DETAILS: Rules to followNo invoice, no sale.",
    ]);
    expect([atFirst, asked, back]).toEqual([false, true, false]);
    expect(bare).toEqual(["H2: Flow return"]);
    expect(onStep).toBe("1");
    expect(onState).toBe(1);
    expect(onPage).toBe(0);
    expect(counts).toEqual(["2", "1"]);
    expect(file.find("header")?.textContent).toContain("2 comments");
    expect(file.mail()).toContain(
      "Page 1\n2. Bigger total\n\nPage 2, state Card refused\n1. Say why the card was refused",
    );
    expect(studio.find('[role="dialog"]')?.textContent).toContain(
      "2 comments, on Page 2, Card refused, Page 1",
    );
  });

  it("show in each space tab the flows with a step there, one over two spaces in both (fails when a flow of the other space stays or one over two drops)", async () => {
    studio = await mountCustomerStudio({ state: shop() });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    const listed = () =>
      file
        .findAll("[data-flow]")
        .map((entry) => entry.getAttribute("data-flow"));

    await file.press("Handheld");
    const handheld = listed();
    await file.press("Counter");

    expect(handheld).toEqual(["receive", "return"]);
    expect(listed()).toEqual(["sell", "return"]);
  });
});

describe("the questions of a customer's file", () => {
  it("hold the open ones to answer and the answered ones, never a draft, and an answer survives a reload, leaves by mail and comes back by id (fails when a draft leaks, an answer is lost on a reload, or it comes back by its number)", async () => {
    studio = await mountCustomerStudio({
      state: shop(),
      questions: QUESTIONS,
      answeredQuestions: { answered: [1] },
    });
    const html = defined(await studio.exportTo(ADDRESS));
    file = await openCustomerFile(html);
    const tab = file
      .findAll('[aria-label="View"] [role="tab"]')
      .map((entry) => entry.textContent);

    await file.press("Questions 2");
    const page = file.find(".cf-questions")?.textContent ?? "";
    defined(file.find('[data-question-answer="1"]')).focus();
    await file.write("The manager");
    file.close();
    file = await openCustomerFile(html);
    await file.press("Questions 2");
    const kept = file.answers();
    const answered = file.find('[data-question="3"]')?.textContent;
    await file.press("See the flow: Flow sell");
    const flow = file
      .find("[data-flow-shown]")
      ?.getAttribute("data-flow-shown");
    await file.press("Send by email");
    const mail = defined(file.mail());
    await studio.paste(mail);
    await studio.runImport();

    expect(html).not.toContain("Draft the team never agreed to");
    expect(tab).toEqual(["Flows", "All pages", "Questions 2"]);
    expect(page).toContain("For Lucas");
    expect(page).toContain("The seller or the manager.");
    expect(page).toContain("Answers: 0 of 2.");
    expect(kept).toEqual(["The manager", ""]);
    expect(answered).toContain("500 euros a day");
    expect(answered).toContain("Answered");
    expect(flow).toBe("sell");
    expect(mail).toContain("Question 1: Who signs a refund?\nThe manager");
    expect(requestsTo("/api/mockup/demo/questions/answers")).toEqual([
      { answers: [{ question: 1, text: "The manager", at: instant }] },
    ]);
    expect(
      studio.find("[data-dms-mockup-customer-import-report]")?.textContent,
    ).toContain("1 question answered, to process");
    expect(requestsTo("/api/mockup/demo/export/job-1/sent")).toEqual([
      { replies: [], questions: [1, 3, 4] },
    ]);
  });
});

describe("the versions sent before, in a customer's file", () => {
  it("show each version sent but the one drawn, with the pictures it was last sent with, and take no comment (fails when a version shows today's pictures, its first sending's, encodes again a picture drawn ahead, or takes a comment)", async () => {
    studio = await mountCustomerStudio({
      state: shop(),
      history: HISTORY,
      version: 4,
    });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    const options = file
      .findAll("[data-version-picker] option")
      .map((option) => option.textContent);

    await file.press("All pages");
    await file.open("p1");
    await file.press("0 comments");
    const canAddLatest = file
      .findAll("button")
      .some((entry) => entry.textContent.includes("Add a comment"));
    const latest = pictureOf("[data-sheet] img");
    await file.choose("[data-version-picker]", "3");
    const banner = file.find(".cf-banner")?.textContent;
    const sent = pictureOf("[data-sheet] img");
    await file.clickAt(300, 300);
    const pins = file.findAll(".cf-pin").length;
    const canAdd = file
      .findAll("button")
      .some((entry) => entry.textContent.includes("Add a comment"));
    await file.open("p4");
    const missing = file.find("[data-sheet]")?.textContent;

    expect(options).toEqual([
      "Version 4, the latest",
      "Version 3, sent on 20 December 2026",
      "Version 1, sent on 2 November 2026",
    ]);
    expect(latest).toBe("picture 2560 of png of p1");
    expect(banner).toContain(
      "You are looking at version 3, sent on 20 December 2026.",
    );
    expect(sent).toBe("png d3");
    expect(pins).toBe(0);
    expect(canAddLatest).toBe(true);
    expect(canAdd).toBe(false);
    expect(missing).toBe("Not in version 3");
  });
});

/** A reply of the team, not sent yet. */
const reply = (id: string, text: string) => ({
  id,
  from: "team" as const,
  text,
  at: "2026-12-22T10:00:00.000Z",
});

/**
 * The customer's comments the team replied to, for a file of the counter:
 * on p1 and on a block since removed, both written in the counter's file,
 * which it holds; on p5 and on a block since moved to p1, both written in the
 * handheld's file, and on p2 in the file of every space, which it leaves out.
 */
const spaceNotes = (): MockupAnnotation[] => [
  ...[
    ["p1", "counter"],
    ["p5", "handheld"],
  ].map(([page, fileSpace]) =>
    annotation({
      id: `customer-on-${page}`,
      page,
      path: undefined,
      anchor: { page },
      text: `Comment on ${page}`,
      fileSpace,
      messages: [reply(`r-${page}`, `Reply on ${page}`)],
    }),
  ),
  annotation({
    id: "customer-moved",
    page: "p1",
    anchor: { block: "moved-block", steps: [] },
    text: "Comment written on the handheld",
    fileSpace: "handheld",
    messages: [reply("r-moved", "Reply on a block moved to the counter")],
  }),
  annotation({
    id: "customer-of-every-space",
    page: "p2",
    path: undefined,
    anchor: { page: "p2" },
    text: "Comment written in the file of every space",
    messages: [reply("r-every", "Reply in the file of every space")],
  }),
  annotation({
    id: "customer-on-no-page",
    page: undefined,
    path: undefined,
    anchor: { block: "removed-block", steps: [] },
    text: "Comment on a removed block",
    fileSpace: "counter",
    messages: [
      {
        id: "r-gone",
        from: "team",
        text: "Reply on no page",
        at: "2026-12-22T10:00:00.000Z",
        sentAt: "2026-12-23T10:00:00.000Z",
      },
    ],
  }),
];

describe("a customer's file of one space", () => {
  it("asks the drawing for that space, lists its pages, its flows, the versions it was sent and the questions and comments on them, leaves the rest out, and brings a comment back with its space (fails when a page, a flow, a version, a question, or a reply on a comment written in a file of another space or of every space reaches the customer or is marked sent, wherever its block is now, when a reply on a removed block never reaches the space its comment came from, when a comment comes back without its space, or another space's sending hides a version's pictures)", async () => {
    studio = await mountCustomerStudio({
      state: shop(),
      questions: QUESTIONS,
      history: SPACES_HISTORY,
      version: 4,
      replies: ["r-p5", "r-p1", "r-moved", "r-every"],
      screens: ["p1", "p2", "p2~refused", "p4", "p3"],
    });
    studio.runtime.notes.push(...spaceNotes());
    const html = defined(await studio.exportTo(ADDRESS, "counter"));
    file = await openCustomerFile(html);
    const flows = file
      .findAll("[data-flow]")
      .map((entry) => entry.getAttribute("data-flow"));
    const versions = file
      .findAll("[data-version-picker] option")
      .map((option) => option.textContent);
    await file.press("All pages");
    const pages = file
      .findAll(".cf-frame[data-page]")
      .map((entry) => entry.getAttribute("data-page"));
    const bar = file.find(".cf-bar")?.textContent;
    await file.open("p1");
    await file.clickAt(320, 40);
    await file.write("Bigger total");
    await file.press("Send by email");
    await studio.paste(defined(file.mail()));
    const back = await studio.runImport();

    expect(requestsTo("/api/mockup/demo/export/pages")).toEqual([
      { space: "counter" },
    ]);
    expect(bar).toContain("Pages of the space Counter");
    expect(flows).toEqual(["sell", "return"]);
    expect(pages).toEqual(["p1", "p2", "p4"]);
    expect(versions).toEqual([
      "Version 4, the latest",
      "Version 3, sent on 20 December 2026",
      "Version 1, sent on 2 November 2026",
    ]);
    expect(html).toContain("Reply on p1");
    expect(html).toContain("Reply on no page");
    expect(html).not.toContain("Reply on p5");
    expect(html).not.toContain("Reply on a block moved to the counter");
    expect(html).not.toContain("Reply in the file of every space");
    expect(html).not.toContain("Which scanner");
    expect(
      studio.runtime.authFetch.mock.calls.flatMap(([url]) =>
        url.startsWith("/api/mockup/demo/history/images/")
          ? [url.split("/").at(-1)]
          : [],
      ),
    ).toEqual(["d3t", "d3", "d3rt", "d3r", "d1"]);
    expect(requestsTo("/api/mockup/demo/export/job-1/sent")).toEqual([
      { replies: ["r-p1"], questions: [1, 3] },
    ]);
    expect(back).toEqual({
      comments: [
        expect.objectContaining({
          page: "p1",
          text: "Bigger total",
          version: 4,
          space: "counter",
        }),
      ],
    });
  });
});
