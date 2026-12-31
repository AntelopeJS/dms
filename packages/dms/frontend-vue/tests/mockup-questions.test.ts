// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import { flushLoaded } from "./helpers/mockup-viewer-parts";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const QUESTIONS_URL = "/api/mockup/demo/questions";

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
  answers?: {
    text: string;
    by: "customer" | "team";
    at: string;
    question: string;
  }[];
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
  createdAt: "2026-12-31T10:00:00.000Z",
  ...extra,
});

let runtime: MockupRuntime;
let viewer: MountedViewer;
let held: Question[];

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];
const row = (number: string) =>
  defined(find(`[data-dms-mockup-question="${number}"]`));
const numbersShown = () =>
  findAll("[data-dms-mockup-question]").map((entry) =>
    entry.getAttribute("data-dms-mockup-question"),
  );
const requests = (method: string) =>
  runtime.authFetch.mock.calls
    .filter(
      ([url, init]) => url.startsWith(QUESTIONS_URL) && init?.method === method,
    )
    .map(([url, init]) => [url, init?.body]);

/** Answers the question routes from `held`, as the backend keeps the folder: an answer makes a question to process. */
function serveQuestions(): void {
  runtime.intercept((url, init) => {
    if (!url.startsWith(QUESTIONS_URL)) return undefined;
    if (init?.method === "PATCH") {
      const id = Number(url.split("/").at(-1));
      const index = held.findIndex((entry) => entry.id === id);
      const body = init.body ?? {};
      const { status } = body;
      const found = defined(held[index]);
      const answered: Question = body.answer
        ? {
            ...found,
            status: "to_process",
            answers: [
              ...(found.answers ?? []),
              {
                text: body.answer,
                by: "team",
                at: "now",
                question: found.text,
              },
            ],
          }
        : {
            ...found,
            ...((status === "open" || status === "answered") && { status }),
          };
      held[index] = answered;
      return Promise.resolve(answered);
    }
    return Promise.resolve({ questions: held, unreadable: ["9.json"] });
  });
}

async function mountQuestions(questions: Question[]): Promise<void> {
  held = questions;
  runtime = stubMockupRuntime({ query: {} });
  serveQuestions();
  viewer = await mountViewer();
  await viewer.publish(
    "state",
    mockupState({
      pages: [mockupPage(), mockupPage({ id: "refunds", title: "Refunds" })],
    }),
  );
  defined(
    find('[data-dms-mockup-view] [aria-label="dms.mockup.questions.title"]'),
  ).click();
  await vi.waitFor(async () => {
    await flushLoaded();
    expect(find("[data-dms-mockup-questions]")).not.toBeNull();
  });
  await flush();
}

const LUCAS = { addressee: "Lucas" };

describe("Questions tab: lists, edits and answers", () => {
  it("lists the questions to answer by addressee, the AI's drafts first with their badge, and counts each tab (fails when drafts hide among the rest or a tab miscounts)", async () => {
    await mountQuestions([
      question(1, "Who signs a refund?", LUCAS),
      question(2, "Can a refund be cash?", {
        ...LUCAS,
        status: "draft",
        by: "ai",
      }),
      question(3, "Who pays the delivery?", { addressee: "The board" }),
      question(4, "Which VAT rate?", { status: "to_process" }),
      question(5, "Who sees the prices?", { status: "answered" }),
    ]);

    const tabs = findAll("[data-dms-mockup-questions-tabs] [role='radio']").map(
      (tab) => tab.textContent?.trim(),
    );
    const headings = findAll("[data-dms-mockup-questions-group] h2").map(
      (heading) => heading.textContent?.trim(),
    );

    expect(tabs).toEqual([
      "dms.mockup.questions.tab_open 3",
      "dms.mockup.questions.tab_to_process 1",
      "dms.mockup.questions.tab_answered 1",
    ]);
    expect(headings).toEqual([
      "dms.mockup.questions.for Lucas",
      "dms.mockup.questions.for The board",
    ]);
    expect(numbersShown()).toEqual(["2", "1", "3"]);
    expect(
      row("2")
        .querySelector("[data-dms-mockup-question-status]")
        ?.textContent?.trim(),
    ).toBe("dms.mockup.questions.status_draft");
    expect(find("[data-dms-mockup-questions-unreadable]")).not.toBeNull();
  });

  it("agrees to a draft, and writes down an answer for the customer, which moves the question to To process (fails when a draft is sent as answered or the answer is lost)", async () => {
    await mountQuestions([
      question(1, "Who signs a refund?", LUCAS),
      question(2, "Can a refund be cash?", {
        ...LUCAS,
        status: "draft",
        by: "ai",
      }),
    ]);

    defined(
      row("2").querySelector<HTMLElement>(
        "[data-dms-mockup-question-action='agree']",
      ),
    ).click();
    await flush();
    defined(
      row("1").querySelector<HTMLElement>(
        "[data-dms-mockup-question-action='answer']",
      ),
    ).click();
    await flush();
    const field = defined(row("1").querySelector("textarea"));
    field.value = "The manager";
    field.dispatchEvent(new Event("input"));
    await flush();
    defined(row("1").querySelector("form")).dispatchEvent(new Event("submit"));
    await flush();

    expect(requests("PATCH")).toEqual([
      [`${QUESTIONS_URL}/2`, { status: "open" }],
      [`${QUESTIONS_URL}/1`, { answer: "The manager" }],
    ]);
    expect(numbersShown()).toEqual(["2"]);
    expect(find("[data-dms-mockup-questions-tabs]")?.textContent).toContain(
      "dms.mockup.questions.tab_to_process 1",
    );
  });

  it("sends only what the form changed, so a link the AI fixed since stays (fails when a save writes back the fields it did not touch)", async () => {
    await mountQuestions([
      question(1, "Who signs a refund?", {
        ...LUCAS,
        link: { page: "quotes" },
      }),
    ]);

    defined(
      row("1").querySelector<HTMLElement>(
        '[data-menu-item="dms.mockup.questions.edit"]',
      ),
    ).click();
    await flush();
    const field = defined(
      viewer.host.querySelector<HTMLTextAreaElement>(
        '[data-dms-mockup-question-field="text"]',
      ),
    );
    field.value = "Who signs a refund over 500 euros?";
    field.dispatchEvent(new Event("input"));
    await flush();
    defined(find("[data-dms-mockup-question-form]")).dispatchEvent(
      new Event("submit"),
    );
    await flush();

    expect(requests("PATCH")).toEqual([
      [`${QUESTIONS_URL}/1`, { text: "Who signs a refund over 500 euros?" }],
    ]);
  });
});

describe("Questions tab: links and filters", () => {
  it("opens the page a question is about, and shows a removed or renamed page as gone (fails when a dead link opens nothing silently or the question vanishes)", async () => {
    await mountQuestions([
      question(1, "Who signs a refund?", { link: { page: "refunds" } }),
      question(2, "Which quotes expire?", { link: { page: "quotes" } }),
    ]);

    const gone = row("2").querySelector("[data-dms-mockup-question-link-gone]");
    defined(
      row("1").querySelector<HTMLElement>("[data-dms-mockup-question-link]"),
    ).click();
    await flush();

    expect(
      row("1")
        .querySelector("[data-dms-mockup-question-link]")
        ?.textContent?.trim(),
    ).toBe("Refunds");
    expect(gone?.textContent?.trim()).toBe(
      "dms.mockup.questions.page_gone quotes",
    );
    expect(runtime.route.query).toEqual({ page: "refunds" });
  });

  it("keeps 200 questions easy to filter: by addressee and by a word of the question or its answer (fails when a filter shows another's questions)", async () => {
    const many = Array.from({ length: 200 }, (_, index) =>
      question(
        index + 1,
        `Question ${index + 1} on ${index % 2 ? "stock" : "refunds"}`,
        {
          addressee: index % 4 === 0 ? "Lucas" : "The board",
        },
      ),
    );
    await mountQuestions(many);

    const all = numbersShown().length;
    const search = defined(find("[data-dms-mockup-questions-search]"));
    if (!(search instanceof HTMLInputElement))
      throw new TypeError("no search field");
    search.value = "refunds";
    search.dispatchEvent(new Event("input"));
    await flush();
    const refunds = numbersShown().length;
    const select = defined(find("[data-dms-mockup-questions-addressee]"));
    if (!(select instanceof HTMLSelectElement))
      throw new TypeError("no addressee filter");
    select.selectedIndex = 1;
    select.dispatchEvent(new Event("change"));
    await flush();

    expect(all).toBe(200);
    expect(refunds).toBe(100);
    expect(numbersShown()).toHaveLength(50);
    expect(
      findAll("[data-dms-mockup-questions-group] h2").map((h) =>
        h.textContent?.trim(),
      ),
    ).toEqual(["dms.mockup.questions.for Lucas"]);
  });

  it("shows a question the AI adds while the tab is open (fails when the tab waits for a reload)", async () => {
    await mountQuestions([question(1, "Who signs a refund?")]);

    await viewer.publish("questions", {
      questions: [
        ...held,
        question(2, "Can a refund be cash?", { status: "draft", by: "ai" }),
      ],
      unreadable: [],
    });

    expect(numbersShown()).toEqual(["2", "1"]);
    expect(find("[data-dms-mockup-questions-unreadable]")).toBeNull();
  });
});
