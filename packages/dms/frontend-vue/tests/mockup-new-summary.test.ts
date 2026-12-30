import { expect, it } from "vitest";
import {
  countFiles,
  csvDimensions,
  folderNameOf,
  receivedChecks,
  SHORT_DESCRIPTION_WORDS,
  summarizeNewMockup,
  type NewMockupForm,
} from "../layers/dms-ui/app/entries/mockups/newMockupSummary";

const PAGE_WORDS = ["page", "pages", "screen", "screens"];
const LONG_WITH_PAGE = `${"word ".repeat(SHORT_DESCRIPTION_WORDS)}and a page`;

function form(over: Partial<NewMockupForm> = {}): NewMockupForm {
  return {
    title: "Order desk",
    description: LONG_WITH_PAGE,
    files: [],
    hasAssistant: true,
    pageWords: PAGE_WORDS,
    ...over,
  };
}

it("names the folder from the title as the backend does: accents dropped, lower case, dashes between runs (fails on a folder that keeps the accents, the case or the spaces)", () => {
  expect(folderNameOf("Équipe café")).toBe("equipe-cafe");
  expect(folderNameOf("  Front -- Desk! ")).toBe("front-desk");
  expect(summarizeNewMockup(form({ title: "Front desk" })).folder).toBe(
    "mockups/front-desk/",
  );
});

it("cuts the folder name at 48 characters with no dash left at the end (fails on a name over 48 or one that ends on a dash)", () => {
  const long = `${"a".repeat(47)} bcd`;
  expect(folderNameOf(long)).toBe("a".repeat(47));
  expect(folderNameOf("x".repeat(100))).toBe("x".repeat(48));
});

it("falls back to `mockup` for a title with no letter or digit (fails on an empty folder name)", () => {
  expect(folderNameOf("???")).toBe("mockup");
  expect(folderNameOf("日本語")).toBe("mockup");
});

it("adds -2 to a stem the mockup API answers on its own, as the backend does (fails on a folder named schema, example or new)", () => {
  expect(folderNameOf("Schema")).toBe("schema-2");
  expect(folderNameOf("Example")).toBe("example-2");
  expect(folderNameOf("New")).toBe("new-2");
  expect(folderNameOf("New order")).toBe("new-order");
});

it("shows no name and no folder while the title is blank (fails on a folder made of the fallback stem for a blank title)", () => {
  const summary = summarizeNewMockup(form({ title: "  " }));

  expect(summary.name).toBeUndefined();
  expect(summary.folder).toBeUndefined();
});

it("shows the title as typed, trimmed (fails on a name that is the folder slug)", () => {
  expect(summarizeNewMockup(form({ title: "  Order Desk " })).name).toBe(
    "Order Desk",
  );
});

it("counts the description's words and the files by type from their extensions, in any case (fails on a PDF counted as an image, an upper-case extension counted as other, or words counted by characters)", () => {
  const summary = summarizeNewMockup(
    form({
      description: "  one two\nthree\t four ",
      files: [
        { name: "a.PNG" },
        { name: "b.jpeg" },
        { name: "spec.pdf" },
        { name: "data.csv" },
        { name: "notes" },
      ],
    }),
  );

  expect(summary.drawnFrom).toEqual({
    words: 4,
    images: 2,
    pdfs: 1,
    others: 2,
  });
  expect(countFiles([])).toEqual({ images: 0, pdfs: 0, others: 0 });
});

it("says no database when none is chosen, and the connection alone when its tables are unknown (fails on a count of zero invented for an existing connection)", () => {
  expect(summarizeNewMockup(form()).data).toEqual({ kind: "none" });
  expect(
    summarizeNewMockup(form({ database: { connection: "shop" } })).data,
  ).toEqual({ kind: "connection", connection: "shop" });
});

it("carries the table count of a new database's analysis, zero included (fails on a count dropped when it is zero)", () => {
  expect(
    summarizeNewMockup(form({ database: { connection: "shop", tables: 12 } }))
      .data,
  ).toEqual({ kind: "connection", connection: "shop", tables: 12 });
  expect(
    summarizeNewMockup(form({ database: { connection: "shop", tables: 0 } }))
      .data,
  ).toEqual({ kind: "connection", connection: "shop", tables: 0 });
});

it("is drawn by the assistant with its three steps when one is connected (fails on the own-agent steps with an assistant)", () => {
  const summary = summarizeNewMockup(form({ hasAssistant: true }));

  expect(summary.drawnBy).toBe("assistant");
  expect(summary.next).toEqual(["assistant_1", "assistant_2", "assistant_3"]);
});

it("is drawn by the own agent with its three steps when no assistant is connected (fails on the assistant steps without an assistant)", () => {
  const summary = summarizeNewMockup(form({ hasAssistant: false }));

  expect(summary.drawnBy).toBe("own_agent");
  expect(summary.next).toEqual(["own_agent_1", "own_agent_2", "own_agent_3"]);
});

it("tips a description under the word threshold, and not one at it (fails on an off-by-one threshold)", () => {
  const under = "page ".repeat(SHORT_DESCRIPTION_WORDS - 1);
  const at = "page ".repeat(SHORT_DESCRIPTION_WORDS);

  expect(summarizeNewMockup(form({ description: under })).tip).toBe("short");
  expect(summarizeNewMockup(form({ description: at })).tip).toBeUndefined();
  expect(summarizeNewMockup(form({ description: "" })).tip).toBe("short");
});

it("tips a long description that names no page, and gives no tip once it does, in any case and for a plural (fails on a tip kept after the description says `Pages`, or on `homepage` read as a page)", () => {
  const filler = "word ".repeat(SHORT_DESCRIPTION_WORDS);

  expect(summarizeNewMockup(form({ description: filler })).tip).toBe("no_page");
  expect(
    summarizeNewMockup(form({ description: `${filler}homepage` })).tip,
  ).toBe("no_page");
  expect(
    summarizeNewMockup(form({ description: `${filler}two Pages` })).tip,
  ).toBeUndefined();
  expect(
    summarizeNewMockup(
      form({ description: `${filler}an écran.`, pageWords: ["écran"] }),
    ).tip,
  ).toBeUndefined();
});

it("reads the page words of the locale it is given (fails on a word list fixed to English)", () => {
  const filler = "mot ".repeat(SHORT_DESCRIPTION_WORDS);
  const description = `${filler}une page de commandes`;

  expect(summarizeNewMockup(form({ description })).tip).toBeUndefined();
  expect(
    summarizeNewMockup(form({ description, pageWords: ["écran"] })).tip,
  ).toBe("no_page");
  expect(summarizeNewMockup(form({ description, pageWords: [] })).tip).toBe(
    "no_page",
  );
});

it("gives the short tip before the no-page one (fails on both tips at once or the no-page one hiding the short one)", () => {
  expect(summarizeNewMockup(form({ description: "orders" })).tip).toBe("short");
});

it("counts a CSV's rows and columns whatever its delimiter and line ends, a quoted line break inside one row and blank lines left out (fails on a semicolon file read as one column, a CRLF counted twice, or a quoted line break counted as a row)", () => {
  expect(csvDimensions("a;b;c;d\r\n1;2;3;4\r\n\r\n5;6;7;8\r\n")).toEqual({
    rows: 2,
    columns: 4,
  });
  expect(csvDimensions('id,note\n1,"two\nlines"\n')).toEqual({
    rows: 1,
    columns: 2,
  });
  expect(csvDimensions("")).toEqual({ rows: 0, columns: 0 });
});

it("says the database is not ready, read, empty or not read, as the form holds it (fails on a failed read or an empty table list shown as ready)", () => {
  const database = (value: Parameters<typeof receivedChecks>[0]["database"]) =>
    receivedChecks({
      title: "",
      description: "",
      files: [],
      database: value,
    }).find(({ part }) => part === "database")?.status;

  expect(database({ kind: "none" })).toBe("none");
  expect(database({ kind: "waiting" })).toBe("waiting");
  expect(database({ kind: "reading" })).toBe("reading");
  expect(database({ kind: "failed" })).toBe("not_read");
  expect(database({ kind: "read", tables: 0 })).toBe("no_table");
  expect(database({ kind: "read", tables: 2 })).toBe("ready");
});
