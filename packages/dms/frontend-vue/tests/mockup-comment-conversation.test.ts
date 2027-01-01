// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { defined } from "./helpers/defined";
import {
  annotation,
  flush,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import {
  mountOverviewViewer,
  overviewDriver,
  overviewPages,
} from "./helpers/mockup-overview";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const { find, findAll, openOverview, sayFrom, drawFrom, pointer } =
  overviewDriver(() => viewer);

const onPage = (page: string) => ({
  page,
  path: undefined,
  anchor: { page },
});

const TEAM = annotation({ id: "team-1", ...onPage("p2"), text: "Tighten" });

const CUSTOMER = annotation({
  id: "customer-c1",
  ...onPage("p1"),
  text: "Show the VAT per line",
  version: 3,
  messages: [
    {
      id: "m1",
      from: "team",
      text: "The rate, the amount, or both?",
      at: "2026-12-20T10:00:00.000Z",
      outcome: "question",
      sentAt: "2026-12-21T10:00:00.000Z",
    },
    {
      id: "m2",
      from: "customer",
      text: "Both",
      at: "2026-12-22T10:00:00.000Z",
    },
  ],
  proposal: {
    text: "Each line shows the rate and the amount.",
    outcome: "fixed",
    at: "2026-12-23T10:00:00.000Z",
  },
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const segment = (label: string) =>
  defined(
    findAll('[data-dms-mockup-comments] [role="radio"]').find(
      (button) => button.textContent?.trim().startsWith(label) === true,
    ),
  );

const replies = () =>
  runtime.authFetch.mock.calls
    .filter(([, init]) => init?.method === "PATCH")
    .map(([url, init]) => [url, init?.body]);

function replyField(): HTMLTextAreaElement {
  const field = find("[data-dms-mockup-conversation] textarea");
  if (!(field instanceof HTMLTextAreaElement)) {
    throw new TypeError("the conversation shows no reply field");
  }
  return field;
}

async function type(text: string): Promise<void> {
  const field = replyField();
  field.value = text;
  field.dispatchEvent(new Event("input"));
  await flush();
}

/** A customer's comment on p1 with a reply of the team not sent yet, written in the file of the space `fileSpace`, else of every space. */
const waiting = (id: string, fileSpace?: string) =>
  annotation({
    id: `customer-${id}`,
    ...onPage("p1"),
    text: `Comment ${id}`,
    ...(fileSpace !== undefined && { fileSpace }),
    messages: [
      {
        id: `r-${id}`,
        from: "team",
        text: "Noted",
        at: "2026-12-20T10:00:00.000Z",
        outcome: "planned",
      },
    ],
  });

describe("the conversation on a customer's comment", () => {
  it("lists the team's comments apart from the customer's, opens a customer's comment on its conversation with the AI's proposal, and sends only the reply and outcome the user leaves (fails when a team comment opens a conversation, the proposal goes without a click, or an outcome the user took off is sent)", async () => {
    ({ viewer, runtime } = await mountOverviewViewer(3, [TEAM, CUSTOMER]));
    await openOverview({ boot: false });

    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    const teamRows = findAll("[data-dms-mockup-comment-row]").map((row) =>
      row.getAttribute("data-dms-mockup-comment-row"),
    );
    defined(find('[data-dms-mockup-comment-row="team-1"]')).click();
    await flush();
    const afterTeamClick = find("[data-dms-mockup-conversation]");

    segment("dms.mockup.comments.filter_customer").click();
    await flush();
    const customerRow = defined(
      find('[data-dms-mockup-comment-row="customer-c1"]'),
    );
    const waiting = customerRow.querySelector(
      "[data-dms-mockup-comment-waiting]",
    )?.textContent;
    customerRow.click();
    await flush();
    const conversation = defined(find("[data-dms-mockup-conversation]"));
    const proposed = replyField().value;
    const sentLines = findAll("[data-dms-mockup-conversation-sent]").map(
      (line) => line.textContent?.trim(),
    );
    const effectBefore = find(
      "[data-dms-mockup-conversation-effect]",
    )?.textContent?.trim();
    const sentBeforeClick = replies();

    await type("Each line shows both now.");
    segment("dms.mockup.comments.outcome_fixed").click();
    await flush();
    const effectAfter = find(
      "[data-dms-mockup-conversation-effect]",
    )?.textContent?.trim();
    defined(find("[data-dms-mockup-conversation-send]")).click();
    await vi.waitFor(() => expect(replies()).toHaveLength(1));

    expect(teamRows).toEqual(["team-1"]);
    expect(afterTeamClick).toBeNull();
    expect(waiting).toBe("dms.mockup.comments.to_check");
    expect(conversation.textContent).toContain("Show the VAT per line");
    expect(conversation.textContent).toContain("Both");
    expect(proposed).toBe("Each line shows the rate and the amount.");
    expect(sentLines[0]).toContain("dms.mockup.comments.sent_on");
    expect(effectBefore).toBe("dms.mockup.comments.effect_fixed");
    expect(sentBeforeClick).toEqual([]);
    expect(effectAfter).toBe("dms.mockup.comments.effect_none");
    expect(replies()).toEqual([
      [
        "/api/mockup/demo/annotations/customer-c1",
        { reply: { text: "Each line shows both now." } },
      ],
    ]);
  });

  it("opens a customer's pin on the customer's words and a Reply that leads to the conversation, while a team pin keeps its editing and Resolve (fails when the customer's card edits their text or resolves it)", async () => {
    ({ viewer, runtime } = await mountOverviewViewer(3, [TEAM, CUSTOMER]));
    await openOverview();
    for (const page of ["p1", "p2"]) {
      await sayFrom(page, { type: "ready" });
      await drawFrom(page, [
        { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
      ]);
    }
    const cardOf = async (id: string) => {
      find(`[data-dms-mockup-pin="${id}"]`)?.dispatchEvent(
        pointer("pointerdown", { x: 1, y: 1 }),
      );
      window.dispatchEvent(pointer("pointerup", { x: 1, y: 1 }));
      await flush();
      return defined(find(`[data-dms-mockup-pin-card="${id}"]`));
    };
    const tools = (card: HTMLElement) => ({
      edits: card.querySelector("textarea") !== null,
      resolves: card.querySelector("[data-dms-mockup-pin-status]") !== null,
    });

    const teamTools = tools(await cardOf("team-1"));
    const card = await cardOf("customer-c1");
    const customerTools = tools(card);
    const words = card
      .querySelector("[data-dms-mockup-pin-customer-text]")
      ?.textContent?.trim();
    defined(
      card.querySelector<HTMLElement>("[data-dms-mockup-pin-converse]"),
    ).click();
    await flush();

    expect(teamTools).toEqual({ edits: true, resolves: true });
    expect(customerTools).toEqual({ edits: false, resolves: false });
    expect(words).toBe("Show the VAT per line");
    expect(find("[data-dms-mockup-conversation]")?.textContent).toContain(
      "The rate, the amount, or both?",
    );
    expect(replyField().value).toBe("Each line shows the rate and the amount.");
  });

  it("tells on a closed comment that a reply keeps it closed, and that Planned opens it again (fails when it says a closed comment stays open)", async () => {
    const closed = annotation({
      id: "customer-c2",
      ...onPage("p1"),
      text: "Hide the archived quotes",
      status: "resolved",
    });
    ({ viewer, runtime } = await mountOverviewViewer(3, [closed]));
    await openOverview({ boot: false });

    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    defined(find('[data-dms-mockup-comment-row="customer-c2"]')).click();
    await flush();
    const effect = () =>
      find("[data-dms-mockup-conversation-effect]")?.textContent?.trim();
    const withoutOutcome = effect();
    segment("dms.mockup.comments.outcome_planned").click();
    await flush();

    expect(withoutOutcome).toBe("dms.mockup.comments.effect_stays_closed");
    expect(effect()).toBe("dms.mockup.comments.effect_reopens");
  });
});

describe("a reply prepared for the staging", () => {
  it("says a reply prepared for the staging is ready for it, and one in a saved customer file is sent (fails when a reply the team has not deployed yet reads as sent)", async () => {
    const sent = (id: string, sentVia?: "staging") => ({
      id,
      from: "team" as const,
      text: `Reply ${id}`,
      at: "2026-12-20T10:00:00.000Z",
      sentAt: "2026-12-21T10:00:00.000Z",
      ...(sentVia && { sentVia }),
    });
    const note = annotation({
      id: "customer-c2",
      ...onPage("p1"),
      text: "Sort by city",
      messages: [sent("in-file"), sent("for-staging", "staging")],
    });
    ({ viewer, runtime } = await mountOverviewViewer(3, [note]));
    await openOverview({ boot: false });
    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    segment("dms.mockup.comments.filter_customer").click();
    await flush();
    defined(find('[data-dms-mockup-comment-row="customer-c2"]')).click();
    await flush();

    const lines = findAll("[data-dms-mockup-conversation-sent]").map(
      (line) => line.textContent?.trim().split(" ")[0],
    );
    expect(lines).toEqual([
      "dms.mockup.comments.sent_on",
      "dms.mockup.comments.ready_on",
    ]);
  });
});

describe("a new proposal of the AI in an open conversation", () => {
  it("puts a new proposal of the AI in a reply box left as proposed, says so, and keeps one the user wrote in (fails when a new proposal wipes what the user typed, or swaps the one the user was reading without a word)", async () => {
    ({ viewer, runtime } = await mountOverviewViewer(3, [CUSTOMER]));
    await openOverview({ boot: false });
    const propose = (text: string, at: string) =>
      viewer.publish("annotations", {
        annotations: [
          { ...CUSTOMER, proposal: { text, outcome: "planned", at } },
        ],
      });

    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    defined(find('[data-dms-mockup-comment-row="customer-c1"]')).click();
    await flush();
    await propose("Next month", "2026-12-24T10:00:00.000Z");
    const untouched = replyField().value;
    const renewed = find("[data-dms-mockup-conversation-renewed]");
    await type("Each line shows both now.");
    const afterTyping = find("[data-dms-mockup-conversation-renewed]");
    await propose("In the spring", "2026-12-25T10:00:00.000Z");

    expect(untouched).toBe("Next month");
    expect(renewed?.textContent?.trim()).toBe(
      "dms.mockup.comments.proposal_renewed",
    );
    expect(afterTyping).toBeNull();
    expect(replyField().value).toBe("Each line shows both now.");
  });

  it("keeps the outcome the user picked on a proposal when the AI proposes again (fails when a new proposal swaps the outcome and the text the user was reading)", async () => {
    ({ viewer, runtime } = await mountOverviewViewer(3, [CUSTOMER]));
    await openOverview({ boot: false });
    const effect = () =>
      find("[data-dms-mockup-conversation-effect]")?.textContent?.trim();

    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    defined(find('[data-dms-mockup-comment-row="customer-c1"]')).click();
    await flush();
    segment("dms.mockup.comments.outcome_question").click();
    await flush();
    await viewer.publish("annotations", {
      annotations: [
        {
          ...CUSTOMER,
          proposal: {
            text: "In the spring",
            outcome: "planned",
            at: "2026-12-25T10:00:00.000Z",
          },
        },
      ],
    });

    expect(replyField().value).toBe("Each line shows the rate and the amount.");
    expect(effect()).toBe("dms.mockup.comments.effect_question");
  });

  it("says which file takes a reply not sent yet: the next one, of every space, of the space of the comment's file, or none once that space can no longer be exported (fails when a reply that no file the Studio can export holds says it leaves with the next one)", async () => {
    const notes = [
      waiting("every"),
      waiting("counter", "counter"),
      waiting("kiosk", "kiosk"),
    ];
    ({ viewer, runtime } = await mountOverviewViewer(3, notes));
    await openOverview({ boot: false });
    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    segment("dms.mockup.comments.filter_customer").click();
    await flush();
    const waitsFor = async (id: string) => {
      defined(find(`[data-dms-mockup-comment-row="customer-${id}"]`)).click();
      await flush();
      const line = find(
        "[data-dms-mockup-conversation-sent]",
      )?.textContent?.trim();
      defined(find("[data-dms-mockup-conversation-back]")).click();
      await flush();
      return line;
    };
    const withoutSpaces = [await waitsFor("every"), await waitsFor("counter")];
    await viewer.publish(
      "state",
      mockupState({
        pages: overviewPages(3),
        spaces: [
          { id: "counter", title: "Counter" },
          { id: "handheld", title: "Handheld" },
        ],
      }),
    );
    await flush();
    const withSpaces = [
      await waitsFor("every"),
      await waitsFor("counter"),
      await waitsFor("kiosk"),
    ];

    expect(withoutSpaces).toEqual([
      "dms.mockup.comments.leaves_next",
      "dms.mockup.comments.leaves_none",
    ]);
    expect(withSpaces).toEqual([
      "dms.mockup.comments.leaves_next_every",
      "dms.mockup.comments.leaves_next_space Counter",
      "dms.mockup.comments.leaves_none",
    ]);
  });
});
