// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { crmPages, CRM_CATEGORIES } from "./helpers/crm-mockup";
import {
  type CustomerFileWindow,
  type CustomerStudio,
  mountCustomerStudio,
  openCustomerFile,
} from "./helpers/customer-file";
import { defined } from "./helpers/defined";
import { annotation } from "./helpers/mockup-runtime";

const ADDRESS = "studio@example.com";
const anyId: unknown = expect.stringMatching(/^[\da-f]{16}$/);
const writtenAt: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
);

const onLeads = { page: "leads", path: undefined, anchor: { page: "leads" } };

/** A note of the team, and two customer's comments: one the team reworded, and replied to in a file sent before, then again since; one with no reply sent. */
const NOTES = [
  annotation({ id: "team-1", ...onLeads, text: "Private team note" }),
  annotation({
    id: "customer-comment-1",
    ...onLeads,
    text: "Team reading: sort the leads by city",
    importedText: "Sort by city",
    status: "resolved",
    messages: [
      {
        id: "m1",
        from: "team",
        text: "Sorted by city now",
        at: "2026-12-20T10:00:00.000Z",
        outcome: "fixed",
        sentAt: "2026-12-21T10:00:00.000Z",
      },
      {
        id: "m2",
        from: "team",
        text: "Unsent second reply",
        at: "2026-12-22T10:00:00.000Z",
      },
    ],
    proposal: {
      text: "Unsent proposal",
      outcome: "planned",
      at: "2026-12-23T10:00:00.000Z",
    },
  }),
  annotation({ id: "customer-comment-2", ...onLeads, text: "Bigger logo" }),
];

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

/** Asks what the Studio told the backend the saved file sent. */
const markedSent = () =>
  studio.runtime.authFetch.mock.calls
    .filter(([url]) => url === "/api/mockup/demo/export/job-1/sent")
    .map(([, init]) => init?.body);

describe("the replies of the team, in the customer's file", () => {
  it("carry only the replies sent to the customer's comments, under the customer's own words, open the list on them without a count of comments over them, and bring the customer's answer back to its comment (fails when a team note, a team rewording, a reply not sent yet or the AI's proposal reaches the customer, the Replied tab shows the count of comments to send, or an answer is lost on its way back or comes without the time the customer wrote it)", async () => {
    studio = await mountCustomerStudio({
      state: { pages: crmPages(), categories: CRM_CATEGORIES },
    });
    studio.runtime.notes.push(...NOTES);

    const html = defined(await studio.exportTo(ADDRESS));
    file = await openCustomerFile(html);
    const listed = file
      .findAll("[data-conversation]")
      .map((entry) => entry.getAttribute("data-conversation"));
    const shown = file.find('[data-conversation="comment-1"]')?.textContent;
    const headOnReplied = file.findAll(".cf-comments-head > *").length;
    await file.press("To send 0");
    const headOnToSend = file.find(".cf-comments-head h2")?.textContent;
    await file.press("Replied 1");
    const answer = defined(file.find('[data-answer="comment-1"]'));
    answer.focus();
    await file.write("Not on the total line");
    await file.press("Send by email");
    const mail = defined(file.mail());
    await studio.paste(mail);
    const imported = await studio.runImport();

    expect(html).not.toContain("Private team note");
    expect(html).not.toContain("Team reading");
    expect(html).not.toContain("Unsent");
    expect(html).not.toContain("Bigger logo");
    expect(listed).toEqual(["comment-1"]);
    expect(shown).toContain("Sort by city");
    expect(shown).toContain("Sorted by city now");
    expect(shown).toContain("Fixed");
    expect(headOnReplied).toBe(1);
    expect(headOnToSend).toBe("0 comments");
    expect(mail).toContain("In reply to “Sort by city”\nNot on the total line");
    expect(imported).toEqual({
      comments: [],
      answers: [
        {
          id: anyId,
          comment: "comment-1",
          text: "Not on the total line",
          at: writtenAt,
        },
      ],
    });
  });

  it("carry the replies the drawing named, a comment whose block was removed included, and mark sent only those the saved file holds (fails when a reply on a comment whose page is gone never leaves or shows under no page name, one written during the drawing is marked sent, or one on a comment written in the file of one space reaches the file of every space or is marked sent by it)", async () => {
    studio = await mountCustomerStudio({
      state: { pages: crmPages(), categories: CRM_CATEGORIES },
      replies: ["m2", "gone-reply", "kiosk-reply"],
    });
    studio.runtime.notes.push(
      ...NOTES,
      annotation({
        id: "customer-comment-3",
        page: undefined,
        path: undefined,
        anchor: { block: "removed-block", steps: [] },
        text: "Drop the banner",
        messages: [
          {
            id: "gone-reply",
            from: "team",
            text: "Dropped",
            at: "2026-12-22T10:00:00.000Z",
            outcome: "fixed",
          },
        ],
      }),
      annotation({
        id: "customer-comment-4",
        page: "archived",
        path: undefined,
        anchor: { page: "archived" },
        text: "Keep the archive",
        messages: [
          {
            id: "archive-reply",
            from: "team",
            text: "Kept",
            at: "2026-12-22T10:00:00.000Z",
            sentAt: "2026-12-23T10:00:00.000Z",
          },
        ],
      }),
      annotation({
        id: "customer-comment-5",
        ...onLeads,
        text: "Written in the file of the kiosk",
        fileSpace: "kiosk",
        messages: [
          {
            id: "kiosk-reply",
            from: "team",
            text: "Reply for the kiosk",
            at: "2026-12-22T10:00:00.000Z",
          },
        ],
      }),
    );

    const html = defined(await studio.exportTo(ADDRESS));
    file = await openCustomerFile(html);
    const removed = file.find('[data-conversation="comment-3"]')?.textContent;
    const missing = file.find(
      '[data-conversation="comment-4"] .cf-entry-page',
    )?.textContent;

    expect(html).toContain("Unsent second reply");
    expect(html).not.toContain("Unsent proposal");
    expect(html).not.toContain("Reply for the kiosk");
    expect(removed).toContain("Page removed");
    expect(removed).toContain("Drop the banner");
    expect(removed).toContain("Dropped");
    expect(missing).toBe("Page removed");
    expect(markedSent()).toEqual([
      { replies: ["m2", "gone-reply"], questions: [] },
    ]);
  });
});

describe("the list of comments, in the customer's file", () => {
  it("opens at first on a computer and not on a phone, and its button counts the replies on both (fails when the list takes half a phone's screen at first, or its button hides the replies)", async () => {
    studio = await mountCustomerStudio({
      state: { pages: crmPages(), categories: CRM_CATEGORIES },
    });
    studio.runtime.notes.push(...NOTES);
    const html = defined(await studio.exportTo(ADDRESS));
    const listButton = (window: CustomerFileWindow) => {
      const shown = window.find(".cf-header [aria-pressed]");
      return [shown?.textContent, shown?.getAttribute("aria-pressed")];
    };

    file = await openCustomerFile(html);
    const onComputer = listButton(file);
    const isListOnComputer = file.find(".cf-comments") !== null;
    file.close();
    file = await openCustomerFile(html, "phone");

    expect(onComputer).toEqual(["0 comments1 reply", "true"]);
    expect(isListOnComputer).toBe(true);
    expect(file.find(".cf-comments")).toBeNull();
    expect(listButton(file)).toEqual(["0 comments1 reply", "false"]);
  });
});
