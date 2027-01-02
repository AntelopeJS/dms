// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import viewer from "virtual:dms-customer-file";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import { customerHtml } from "../layers/dms-ui/app/entries/customer-file/customerHtml";
import { parseLiveRequest } from "../layers/dms-ui/app/entries/customer-file/customerLive";
import {
  keepSaved,
  liveOf,
  savedAtOf,
  savedListOf,
  savedOf,
  stagingSaves,
  takeOwnChanges,
} from "../layers/dms-ui/app/entries/customer-file/customerStaging";
import {
  type CustomerFileWindow,
  openCustomerFile,
  SHEET,
} from "./helpers/customer-file";
import { AT, FEEDBACK, feedback, FILE } from "./helpers/staging-file";

let file: CustomerFileWindow | undefined;

afterEach(() => {
  file?.close();
  document.body.replaceChildren();
  localStorage.clear();
});

describe("a file shown live on the staging Studio, as the other members write", () => {
  it("shows what the members write as the Studio sends it, as a reload would: a comment its author deleted goes with every reply on it, the member's own included, and another member's new comment shows under their name, and the list the file hands back saves nothing (fails when a deleted comment or a reply on it stays, a new comment does not show, or the Studio writes the cascaded reply again)", async () => {
    const posted: JsonValue[] = [];
    const onMessage = (event: MessageEvent<JsonValue>) =>
      posted.push(event.data);
    addEventListener("message", onMessage);
    const saved = savedOf(liveOf(FEEDBACK, FILE));
    const opened = await openCustomerFile(
      customerHtml(FILE, new Map(), viewer, liveOf(FEEDBACK, FILE)),
    );
    file = opened;
    const after = [
      ...FEEDBACK.filter(({ id }) => id !== "theirs-001" && id !== "mine-rep1"),
      feedback({
        id: "dora-0001",
        page: "leads",
        x: 10,
        y: 20,
        text: "Can the list show the owner?",
        author: "Dora",
      }),
    ];
    const live = liveOf(after, FILE);
    const own = takeOwnChanges(saved, live);

    opened.window.dispatchEvent(
      new MessageEvent("message", {
        source: opened.window.parent,
        data: {
          type: "dms-studio-live",
          kind: "feedback",
          conversations: FILE.conversations,
          others: live.others,
          own,
        },
      }),
    );
    const handed = () =>
      posted.flatMap((data) => {
        const request = parseLiveRequest(data);
        return request?.kind === "save" && request.list === "answers"
          ? [request.entries]
          : [];
      });
    await vi.waitFor(() => expect(handed()).not.toEqual([]));
    removeEventListener("message", onMessage);

    expect(own).toEqual({ answers: { set: [], gone: ["mine-rep1"] } });
    expect(file.find('[data-entry="theirs-001"]')).toBeNull();
    expect(file.find('[data-entry="dora-0001"]')?.textContent).toContain(
      "Dora",
    );
    expect(file.find('textarea[data-answer="theirs-001"]')).toBeNull();
    expect(file.replies()).not.toContain("Agreed");
    expect(file.comments()).toEqual(["My comment"]);
    expect(
      stagingSaves(
        saved.answers,
        savedListOf("answers", handed().at(-1) ?? []),
      ),
    ).toEqual([]);
  });
});

describe("the member's own words, as the Studio takes them from a live frame", () => {
  it("stay as the member saved them when a frame read before their saves comes late, and take in what they changed in another tab since (fails when a late frame puts back an older text or a reply the member took back, drops a comment they just wrote, or a later change is ignored)", () => {
    const saved = savedOf(liveOf(FEEDBACK, FILE));
    const savedAt = "2026-12-31T10:00:05.000Z";
    const rewritten = {
      page: "leads",
      x: 300,
      y: 400,
      text: "My comment, rewritten",
    };
    const created = { page: "leads", x: 5, y: 6, text: "Written just now" };
    keepSaved(
      saved.comments,
      "mine-0001",
      { path: "/comments/mine-0001", body: rewritten },
      savedAtOf({ id: "mine-0001", at: savedAt }),
    );
    keepSaved(
      saved.comments,
      "new-00001",
      { path: "/comments/new-00001", body: created },
      savedAtOf({ id: "new-00001", at: savedAt }),
    );
    keepSaved(saved.answers, "mine-rep1", undefined, savedAtOf({}));

    const late = takeOwnChanges(
      saved,
      liveOf(FEEDBACK, FILE),
      "2026-12-31T10:00:02.000Z",
    );
    const handedAgain = stagingSaves(
      saved.answers,
      savedListOf("answers", [
        { id: "reply-0001", comment: "conversation-1", text: "Thanks", at: AT },
      ]),
    );
    const after = [
      ...FEEDBACK.filter(({ id }) => id !== "mine-rep1").map((entry) =>
        entry.id === "mine-0001"
          ? { ...entry, text: rewritten.text, at: savedAt }
          : entry,
      ),
      feedback({ id: "new-00001", ...created, at: savedAt, mine: true }),
    ];
    const fresh = takeOwnChanges(
      saved,
      liveOf(after, FILE),
      "2026-12-31T10:00:06.000Z",
    );
    const elsewhere = takeOwnChanges(
      saved,
      liveOf(
        after.map((entry) =>
          entry.id === "mine-0001"
            ? {
                ...entry,
                text: "From my other tab",
                at: "2026-12-31T10:00:08.000Z",
              }
            : entry,
        ),
        FILE,
      ),
      "2026-12-31T10:00:09.000Z",
    );

    expect({ late, handedAgain, fresh }).toEqual({
      late: {},
      handedAgain: [],
      fresh: {},
    });
    expect(saved.answers.has("mine-rep1")).toBe(false);
    expect(elsewhere).toEqual({
      comments: {
        set: [
          expect.objectContaining({
            id: "mine-0001",
            text: "From my other tab",
          }),
        ],
        gone: [],
      },
    });
  });
});

describe("a file shown live on the staging Studio, as the other members point", () => {
  it("draws another member's cursor where they point on a page, on its step of a flow, its frame of the diagram and the page open, never one of another version or page, and tells the Studio where the member points in the page's pixels (fails when a cursor shows on another page or version, or the place sent is not in the page's pixels)", async () => {
    const posted: JsonValue[] = [];
    const onMessage = (event: MessageEvent<JsonValue>) =>
      posted.push(event.data);
    addEventListener("message", onMessage);
    const withFlow = {
      ...FILE,
      flows: [
        {
          id: "sell",
          role: "Seller",
          chapter: "Selling",
          title: "From a lead to a deal",
          steps: [{ page: "leads", text: "Finds a lead" }],
        },
      ],
    };
    const opened = await openCustomerFile(
      customerHtml(withFlow, new Map(), viewer, liveOf([], withFlow)),
    );
    file = opened;
    opened.window.dispatchEvent(
      new MessageEvent("message", {
        source: opened.window.parent,
        data: {
          type: "dms-studio-live",
          kind: "cursors",
          cursors: [
            {
              id: "ana",
              name: "Ana",
              version: 3,
              page: "leads",
              x: 640,
              y: 400,
            },
            { id: "old", name: "Old", version: 2, page: "leads", x: 1, y: 1 },
            { id: "far", name: "Far", version: 3, page: "deals", x: 1, y: 1 },
            { id: "away", name: "Away", version: 3 },
          ],
        },
      }),
    );
    await vi.waitFor(() =>
      expect(opened.find(".cf-step .cf-cursor")).not.toBeNull(),
    );
    const drawn = (surface: string) =>
      opened.findAll(`${surface} .cf-cursor`).map((cursor) => ({
        name: cursor.textContent,
        left: cursor.style.left,
        top: cursor.style.top,
      }));
    const onStep = drawn('.cf-step[data-page="leads"]');
    await opened.press("dms.mockup.customer.tab_pages");
    const onFrame = drawn('.cf-frame[data-page="leads"]');
    await opened.open("leads");
    const onSheet = drawn('[data-sheet="leads"]');
    const sheet = opened.find("[data-sheet]");
    sheet?.dispatchEvent(
      new MouseEvent("pointermove", {
        bubbles: true,
        clientX: SHEET.left + 100,
        clientY: SHEET.top + 150,
      }),
    );
    const pointed = () =>
      posted.flatMap((data) => {
        const request = parseLiveRequest(data);
        return request?.kind === "cursor" ? [request.place] : [];
      });
    await vi.waitFor(() => expect(pointed()).not.toEqual([]));
    removeEventListener("message", onMessage);

    const ana = [{ name: "Ana", left: "50%", top: "50%" }];
    expect({ onStep, onFrame, onSheet }).toEqual({
      onStep: ana,
      onFrame: ana,
      onSheet: ana,
    });
    expect(
      new Set(
        opened.findAll(".cf-cursor").map(({ textContent }) => textContent),
      ),
    ).toEqual(new Set(["Ana"]));
    expect(posted.map((data) => parseLiveRequest(data)?.kind)).toContain(
      "ready",
    );
    expect(pointed().at(-1)).toEqual({
      version: 3,
      page: "leads",
      x: 200,
      y: 300,
    });
  });
});
