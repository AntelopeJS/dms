// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportAnswer } from "../layers/dms-ui/app/entries/customer-file/customerImport";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { crmPages, CRM_CATEGORIES } from "./helpers/crm-mockup";
import {
  type CustomerFileWindow,
  type CustomerStudio,
  forgedCode,
  mountCustomerStudio,
  openCustomerFile,
} from "./helpers/customer-file";
import { defined } from "./helpers/defined";
import { annotation, flush } from "./helpers/mockup-runtime";

const ADDRESS = "studio@example.com";
const HOSTILE = `</script><script>parent.hacked = 1</script><img src=x onerror="parent.hacked=1">`;

const TABLE = {
  path: "block-0",
  rect: { x: 320, y: 140, width: 960, height: 200 },
};
const LEADS_HEIGHT = 1000;
const CAPTURES = {
  stored: {
    leads: {
      key: "k",
      src: "data:image/webp;base64,AAAA",
      height: LEADS_HEIGHT,
      blocks: [TABLE],
    },
  },
};

const pages = () =>
  crmPages().map((page) =>
    page.id === "leads"
      ? { ...page, paths: { [TABLE.path]: "/pages/1/tree/0" } }
      : page,
  );

const crm = () => ({ pages: pages(), categories: CRM_CATEGORIES });

const DIGEST = /\.[\da-z]+\]$/;

let studio: CustomerStudio;
let file: CustomerFileWindow;

afterEach(() => {
  studio.viewer.unmount();
  document.body.replaceChildren();
  clearMockupCaptures("demo");
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "hacked");
});

describe("Export for a customer", () => {
  it("saves one file that shows the diagram and each page at its full size (fails when the file misses a page, an arrow or a picture)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    expect(file.findAll("[data-page]")).toHaveLength(28);
    expect(file.findAll('[data-arrow="quote>order"]')).toHaveLength(1);
    expect(file.findAll(".cf-arrow-label").map((e) => e.textContent)).toContain(
      "Turn into order",
    );

    await file.open("quote");
    expect(file.find("[data-sheet] img")?.getAttribute("src")).toBe(
      `data:image/webp;base64,${btoa("picture 2560 of png of quote")}`,
    );
  });

  it("falls back to a JPEG data URL when the canvas does not encode WebP", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      function drawn(this: HTMLCanvasElement, done, mime) {
        done(
          new Blob([`jpeg ${this.width}`], {
            type: mime === "image/webp" ? "image/png" : mime,
          }),
        );
      },
    );
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    await file.open("quote");
    expect(file.find("[data-sheet] img")?.getAttribute("src")).toBe(
      `data:image/jpeg;base64,${btoa("jpeg 2560")}`,
    );
  });

  it("holds nothing of the mockup but what the customer sees (fails when a block, a build status or a note of the team leaves with the file)", async () => {
    studio = await mountCustomerStudio({
      state: {
        ...crm(),
        pages: pages().map((page) => ({
          ...page,
          description: "private description",
          tree: [{ type: "KpiCard", options: { title: "private option" } }],
          built: {
            kind: "copy" as const,
            ref: "/private-page",
            recorded: "private-recorded",
            current: "private-current",
            builtChanged: true,
            editedLocally: true,
            localBlocks: [{ change: "added", pointer: "/private-pointer" }],
          },
        })),
      },
    });
    await studio.viewer.publish("annotations", {
      annotations: [annotation({ page: "leads", text: "private note" })],
    });
    const html = defined(await studio.exportTo(ADDRESS));
    file = await openCustomerFile(html);

    expect(html).not.toContain("private");
    expect(html).toContain(ADDRESS);
  });

  it("shows a title as text, whatever it holds (fails when a title closes the script and runs its own)", async () => {
    studio = await mountCustomerStudio({
      state: {
        title: HOSTILE,
        pages: pages().map((page) => ({ ...page, title: HOSTILE })),
      },
    });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));

    expect(file.find("h1")?.textContent).toBe(HOSTILE);
    expect(file.find("[data-page=leads]")?.textContent).toBe(HOSTILE);
    expect(window).not.toHaveProperty("hacked");
  });

  it("refuses what is not one address, and starts nothing (fails when the customer's mail would go nowhere)", async () => {
    studio = await mountCustomerStudio({ state: crm() });

    for (const address of ["", "studio", "a@b", "a@b.com, c@d.com"]) {
      expect(await studio.exportTo(address)).toBeUndefined();
      expect(studio.problem()).toBe("Enter one email address.");
    }
    expect(
      studio.runtime.authFetch.mock.calls.filter(([url]) =>
        url.includes("/export"),
      ),
    ).toEqual([]);
  });

  it("names a page it could not draw, which the file still opens (fails when a missing picture goes unsaid or loses the page)", async () => {
    studio = await mountCustomerStudio({ state: crm(), undrawn: ["planning"] });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    await file.open("planning");

    expect(studio.runtime.toasts).toContainEqual({
      color: "warning",
      title: "These pages have no picture in the file",
      description: "Planning",
    });
    expect(file.find("[data-sheet]")?.textContent).toBe(
      "No picture of this page",
    );
  });

  it("speaks the exporter's language (fails when a customer gets another one)", async () => {
    studio = await mountCustomerStudio({ state: crm(), locale: "fr-FR" });
    const html = defined(await studio.exportTo(ADDRESS));
    file = await openCustomerFile(html);

    expect(html).toContain('<html lang="fr-FR">');
    expect(file.find("header")?.textContent).toContain("Envoyer par e-mail");
    expect(file.find("header")?.textContent).toContain("0 commentaire");
  });
});

describe("the comments of a customer, in the file", () => {
  let html: string;

  beforeEach(async () => {
    studio = await mountCustomerStudio({ state: crm() });
    html = defined(await studio.exportTo(ADDRESS));
    file = await openCustomerFile(html);
  });

  it("are pinned with a click, written, edited and deleted, and an empty one goes away (fails when the first comment loses its text, or an empty pin stays)", async () => {
    await file.open("leads");
    await file.clickAt(840, 240);
    await file.write("Sort by city");
    await file.clickAt(200, 700);
    expect(file.comments()).toEqual(["Sort by city", ""]);

    file.find("header button")?.focus();
    await file.press("Back to all pages");
    expect(file.comments()).toEqual(["Sort by city"]);

    file.find("textarea")?.focus();
    await file.write("Sort by country");
    expect(file.comments()).toEqual(["Sort by country"]);

    await file.press("Delete the comment");
    expect(file.comments()).toEqual([]);
  });

  it("survive a reload, and stay out of another export of the same mockup (fails when a customer loses them, or a new file shows old ones)", async () => {
    await file.open("leads");
    await file.clickAt(840, 240);
    await file.write("Sort by city");
    file.close();
    file = await openCustomerFile(html);
    await file.press("1 comment");
    expect(file.comments()).toEqual(["Sort by city"]);

    const again = defined(await studio.exportTo(ADDRESS));
    file.close();
    file = await openCustomerFile(again);
    expect(file.find("header")?.textContent).toContain("0 comments");
  });

  it("go in the mail while it fits a link, and in a file to attach past that (fails when a long mail is cut, or a short one asks for an attachment)", async () => {
    await file.open("leads");
    await file.clickAt(840, 240);
    await file.write("Sort by city");
    await file.press("Send by email");
    expect(file.mail()).toContain("Leads\n1. Sort by city");
    expect(await file.saved()).toEqual([]);

    file.find("dialog")?.dispatchEvent(new Event("close"));
    file.find("textarea")?.focus();
    await file.write("Sort by city. ".repeat(100));
    await file.press("Send by email");

    const [attached] = await file.saved();
    expect(attached).toContain("Sort by city. Sort by city.");
    expect(file.find("dialog")?.textContent).toContain(
      `attach that file to the email, then send it to ${ADDRESS}`,
    );
    expect(file.find("dialog a")?.getAttribute("href")).toMatch(
      /^mailto:studio@example\.com\?subject=.*comments\.txt\.$/,
    );
  });
});

const anyId: unknown = expect.stringMatching(/^[\da-f]{16}$/);
const anyInstant: unknown = expect.stringMatching(
  /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/,
);
const sent = { id: anyId, page: "leads", at: anyInstant };
const imported = {
  comments: [
    {
      ...sent,
      text: "Sort by city",
      offset: { x: 0.625, y: 240 / LEADS_HEIGHT },
      block: { path: "/pages/1/tree/0", offset: { x: 0.5, y: 0.5 } },
    },
    {
      ...sent,
      text: "Rename > this = é\nplease",
      offset: { x: 0.25, y: 40 / LEADS_HEIGHT },
    },
  ],
};

async function mailOfTwoComments(): Promise<string> {
  file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
  await file.open("leads");
  await file.clickAt(800, 240);
  await file.write("Sort by city");
  await file.clickAt(320, 40);
  await file.write("Rename > this = é\nplease");
  await file.press("Send by email");
  await file.press("Save as a file");
  const [text] = await file.saved();
  return defined(text);
}

describe("Import a customer's comments", () => {
  it("pins them back on their pages, on the block under each, with the version the file shows, from the mail or the file (fails when a comment lands on another page or another spot, or loses the version it was written on)", async () => {
    studio = await mountCustomerStudio({
      state: crm(),
      captures: CAPTURES,
      version: 4,
    });
    const text = await mailOfTwoComments();
    const inVersion = {
      comments: imported.comments.map((entry) => ({ ...entry, version: 4 })),
    };

    await studio.paste(text);
    expect(await studio.runImport()).toEqual(inVersion);

    studio.runtime.authFetch.mockClear();
    await studio.attach(text);
    expect(await studio.runImport()).toEqual(inVersion);
  });

  it("reads a mail a client quoted, wrapped and encoded, and one pasted twice (fails when a real reply cannot be imported)", async () => {
    studio = await mountCustomerStudio({ state: crm(), captures: CAPTURES });
    const text = await mailOfTwoComments();
    const quoted = text.replaceAll(/(.{60})/g, "$1\r\n> ");
    const encoded = text.replaceAll(/(.{70})/g, "$1=\r\n");

    for (const mail of [quoted, encoded, `${text}\n\n${quoted}`]) {
      studio.runtime.authFetch.mockClear();
      await studio.paste(mail);
      expect(await studio.runImport()).toEqual(imported);
    }
  });

  it("says what became of each, and shows whole one whose page is gone (fails when a comment is lost without a word)", async () => {
    studio = await mountCustomerStudio({
      state: crm(),
      imported: {
        updated: ["comment-1"],
        unchanged: ["comment-2"],
        missing: ["comment-3"],
      },
    });
    await studio.paste(
      forgedCode([
        "demo",
        [
          ["comment-1", "leads", 1, 1, "One"],
          ["comment-2", "leads", 1, 1, "Two"],
          ["comment-3", "reports", 1, 1, "Where is it?"],
        ],
      ]),
    );
    await studio.runImport();

    const report = studio.find(
      "[data-dms-mockup-customer-import-report]",
    )?.textContent;
    expect(report).toContain("1 comment updated and open again");
    expect(report).toContain("1 comment already here");
    expect(report).toContain("These comments are on a page the mockup no");
  });

  it("refuses a text that is not whole, not the file's or not for this mockup, and sends nothing (fails when a hostile mail reaches the mockup)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    const good = ["comment-1", "leads", 10, 10, "Fine"];
    const whole = forgedCode(["demo", [good]]);
    const other = forgedCode(["demo", [[...good.slice(0, 4), "Fire"]]]);
    const broken =
      "The code at the end of the email was cut or changed. Ask the customer for the comments as a file.";
    const refused: [mail: string, problem: string][] = [
      ["Hello, all good.", "There are no comments in this text."],
      [whole.slice(0, -20), broken],
      [whole.replace(DIGEST, other.match(DIGEST)?.[0] ?? ""), broken],
      [`${whole}\n${whole.slice(0, 40)}`, broken],
      [`${whole}\n${forgedCode(["states", [good]])}`, broken],
      [forgedCode(["states", [good]]), "on another mockup, “states”"],
      [forgedCode({ demo: [good] }), broken],
      [forgedCode(["demo", []]), broken],
      ...[
        ["../../spec", "leads", 10, 10, "Fine"],
        ["comment-1", "", 10, 10, "Fine"],
        ["comment-1", "leads", 1281, 10, "Fine"],
        ["comment-1", "leads", 10, -1, "Fine"],
        ["comment-1", "leads", "10", 10, "Fine"],
        ["comment-1", "leads", 10, 10, " "],
        ["comment-1", "leads", 10, 10, "a".repeat(2001)],
        ["comment-1", "leads", 10, 10, { toString: "x" }],
      ].map((entry): [string, string] => [
        forgedCode(["demo", [good, entry]]),
        broken,
      ]),
      ...[
        [0, "Yes", "2026-12-31T10:00:00.000Z"],
        [1.5, "Yes", "2026-12-31T10:00:00.000Z"],
        ["1", "Yes", "2026-12-31T10:00:00.000Z"],
        [1, " ", "2026-12-31T10:00:00.000Z"],
        [1, "a".repeat(8001), "2026-12-31T10:00:00.000Z"],
        [1, "Yes", "yesterday"],
      ].map((entry): [string, string] => [
        forgedCode(["demo", [good], [], [entry]]),
        broken,
      ]),
      [
        forgedCode([
          "demo",
          Array.from({ length: 501 }, (_, at) => [
            `comment-${at}`,
            ...good.slice(1),
          ]),
        ]),
        broken,
      ],
    ];

    for (const [mail, problem] of refused) {
      await studio.paste(mail);
      expect(studio.problem()).toContain(problem);
      expect(await studio.runImport()).toBeUndefined();
    }
    await studio.paste(whole);
    expect(await studio.runImport()).toMatchObject({
      comments: [{ id: "comment-1", text: "Fine" }],
    });
  });
});

describe("The import of a customer's comments, when it does not go straight", () => {
  it("opens again on what became of the comments when it was closed before the answer (fails when the report is dropped with the dialog)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    await studio.paste(
      forgedCode(["demo", [["comment-1", "reports", 1, 1, "Where is it?"]]]),
    );
    const pending = Promise.withResolvers<object>();
    studio.runtime.authFetch.mockImplementationOnce(() => pending.promise);
    await studio.runImport();
    studio.find('[role="dialog"] button')?.click();
    await flush();
    expect(studio.find('[role="dialog"]')).toBeNull();

    pending.resolve({
      added: [],
      updated: [],
      answered: [],
      unchanged: [],
      missing: ["comment-1"],
      withdrawn: [],
    });
    await flush();

    expect(
      studio.find("[data-dms-mockup-customer-import-report]"),
    ).not.toBeNull();
  });

  it("says that a file which cannot be read was not imported (fails when a dropped folder changes nothing on screen)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    vi.spyOn(File.prototype, "text").mockRejectedValue(
      new DOMException("could not be read", "NotFoundError"),
    );

    await studio.attach("");

    expect(studio.runtime.toasts).toContainEqual({
      color: "error",
      fallbackKey: "dms.mockup.customer_import.failed",
    });
  });
});

describe("Get the comments of the staging", () => {
  it("offers it once the Studio draws versions for a staging, then imports every comment and answer of the staging with its workspace, as every comment the staging holds, and says which ones their authors deleted (fails when the import drops the staging's flag or a comment's workspace, or the report hides a deletion)", async () => {
    studio = await mountCustomerStudio({
      state: crm(),
      imported: { added: ["comment-1"], withdrawn: ["comment-0"] },
    });
    const label = "Get the comments of the staging";
    const entry = () => studio.find(`[data-menu-item="${label}"]`);
    const feedback = [
      {
        workspace: "acme",
        id: "comment-1",
        kind: "comment",
        text: "One",
        at: "2027-01-01T10:00:00.000Z",
        page: "leads",
        x: 10,
        y: 20,
        version: 3,
      },
      {
        workspace: "acme",
        id: "reply-0001",
        kind: "reply",
        text: "Two",
        at: "2027-01-01T10:01:00.000Z",
        comment: "c-9",
      },
    ];
    studio.runtime.intercept((url) =>
      url === "/api/mockup/demo/staging/feedback"
        ? Promise.resolve({ feedback })
        : undefined,
    );
    const before = entry();

    await studio.viewer.publish("drawing", { state: "ready" });
    defined(entry()).click();
    await vi.waitFor(() =>
      expect(
        studio.find("[data-dms-mockup-customer-import-report]"),
      ).not.toBeNull(),
    );

    expect(before).toBeNull();
    const [, init] = defined(
      studio.runtime.authFetch.mock.calls.find(
        ([url]) => url === "/api/mockup/demo/annotations/import",
      ),
    );
    expect(init?.body).toMatchObject({
      staging: true,
      comments: [{ id: "comment-1", workspace: "acme", version: 3 }],
      answers: [{ id: "reply-0001", comment: "c-9", workspace: "acme" }],
    });
    const report = studio.find("[data-dms-mockup-customer-import-report]");
    expect(report?.textContent).toContain("1 comment added");
    expect(report?.textContent).toContain(
      "1 comment its author deleted on the staging, resolved",
    );
  });
});

describe("A mail pasted while an import is still going on", () => {
  it("keeps no report of the mail before it (fails when the late report of the first mail takes the place of the second)", async () => {
    studio = await mountCustomerStudio({ state: crm() });
    const mailOf = (id: string) =>
      forgedCode(["demo", [[id, "leads", 1, 1, "One"]]]);
    await studio.paste(mailOf("comment-1"));
    let answer = (_report: ImportAnswer) => {};
    studio.runtime.authFetch.mockReturnValueOnce(
      new Promise<ImportAnswer>((resolve) => {
        answer = resolve;
      }),
    );
    await studio.runImport();
    const second = mailOf("comment-2");
    await studio.paste(second);

    answer({
      added: ["comment-1"],
      updated: [],
      answered: [],
      unchanged: [],
      missing: [],
      withdrawn: [],
    });
    await vi.waitFor(() =>
      expect(
        studio
          .find("[data-dms-mockup-customer-import-run]")
          ?.getAttribute("loading"),
      ).not.toBe("true"),
    );

    expect(studio.find("[data-dms-mockup-customer-import-report]")).toBeNull();
    expect(
      studio.find("[data-dms-mockup-customer-import-text]"),
    ).toHaveProperty("value", second);
  });
});
