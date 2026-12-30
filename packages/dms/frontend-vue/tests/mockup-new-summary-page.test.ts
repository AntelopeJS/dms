// @vitest-environment jsdom
import { reactive } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  attach,
  authFetch,
  availableAssistant,
  click,
  mountNewPage,
  startConversation,
  text,
  type,
} from "./helpers/mockup-cards-runtime";
import {
  FakeBuilder,
  field,
  resource,
  URL_TYPED,
  type BuilderScript,
} from "./helpers/fake-builder";
import {
  pickSource,
  settleDatabaseTimers as settle,
} from "./helpers/mockup-new-database";

const SUMMARY = "[data-dms-mockup-new-summary]";
const TITLE = "[data-dms-mockup-new-title]";
const DESCRIPTION = "[data-dms-mockup-new-description]";
const URL_INPUT = "[data-dms-mockup-new-database-url]";
const CONNECT = "[data-dms-mockup-new-database-connect-button]";
const ERP = "erp · postgres · erp";
const TWELVE_WORDS =
  "a back office to follow the daily orders of the shop team";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:preview");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function routeBuilder(script: BuilderScript = {}) {
  const builder = new FakeBuilder(script);
  authFetch.mockImplementation(async (url, options) =>
    url.startsWith("/api/builder")
      ? builder.answer(url, options)
      : { name: "x", references: [] },
  );
}

/** The status the column shows for each part of the request. */
function statuses(root: HTMLElement) {
  const of = (part: string) =>
    root.querySelector<HTMLElement>(
      `[data-dms-mockup-new-summary-part="${part}"]`,
    )?.dataset.dmsMockupNewSummaryStatus;
  return {
    title: of("title"),
    request: of("request"),
    files: of("files"),
    database: of("database"),
  };
}

/** Each table card of the column, its lines joined by ` / `. */
const tableCards = (root: HTMLElement) =>
  [
    ...root.querySelectorAll<HTMLElement>(
      "[data-dms-mockup-new-summary-table]",
    ),
  ].map((card) =>
    [...card.querySelectorAll("p")]
      .map((line) => line.textContent?.trim())
      .join(" / "),
  );

it("draws the column beside the form, after it in the document so a narrow screen shows it below, with Create submitting the form from the bar (fails on a column drawn above the form, or a Create button tied to no form)", async () => {
  const root = await mountNewPage();

  const form = root.querySelector("[data-dms-mockup-new-page]");
  const summary = root.querySelector(SUMMARY);
  expect(
    form &&
      summary &&
      form.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(summary?.closest("[data-dms-mockup-new-page]")).toBeNull();
  expect(text(summary ?? root, "h2")).toBe("What the AI will receive");
  for (const field of [TITLE, DESCRIPTION, "[data-dms-mockup-new-files]"]) {
    expect(form?.querySelector(field)).not.toBeNull();
  }
  const create = root.querySelector<HTMLButtonElement>(
    "[data-dms-mockup-new-actions] [data-dms-mockup-new-create]",
  );
  expect(create?.form).toBe(form);
  expect(
    root.querySelector(
      "[data-dms-mockup-new-actions] [data-dms-mockup-new-cancel]",
    ),
  ).not.toBeNull();
});

it("says what is ready from the form alone: nothing at first, the title once the request proposes one, the request once it holds twelve words, the files while one is attached (fails on a status that does not follow the form, or a file kept after it is removed)", async () => {
  const root = await mountNewPage();
  expect(statuses(root)).toEqual({
    title: "missing",
    request: "missing",
    files: "none",
    database: "none",
  });
  expect(text(root, SUMMARY)).toContain("None");

  await type(root, DESCRIPTION, "Front desk for a clinic");
  expect(statuses(root)).toMatchObject({ title: "ready", request: "short" });

  await type(root, DESCRIPTION, TWELVE_WORDS);
  expect(statuses(root)).toMatchObject({ request: "ready" });

  await type(root, TITLE, " ");
  expect(statuses(root)).toMatchObject({ title: "missing" });

  await attach(root, [new File(["a"], "brief.pdf")]);
  expect(statuses(root)).toMatchObject({ files: "ready" });
  await click(root.querySelector("[data-dms-mockup-new-file-remove]") ?? root);
  expect(statuses(root)).toMatchObject({ files: "none" });
});

it("previews the images, and the documents with the rows and columns of a CSV and the size of the others (fails on an image listed as a document, a header counted as a row, or a column count split on commas inside quotes)", async () => {
  const root = await mountNewPage();

  await attach(root, [
    new File(["png"], "sketch.png"),
    new File(
      ['name,"city, country",total\nAda,"Paris, FR",3\nBob,Rome,4\n'],
      "rows.csv",
    ),
    new File(["x".repeat(2048)], "brief.pdf"),
  ]);
  await vi.waitFor(() =>
    expect(text(root, "[data-dms-mockup-new-summary-documents]")).toContain(
      "2 rows, 3 columns",
    ),
  );

  const images = root.querySelectorAll("[data-dms-mockup-new-summary-image]");
  expect(images).toHaveLength(1);
  expect(images[0]?.querySelector("img")?.getAttribute("src")).toBe(
    "blob:preview",
  );
  const documents = [
    ...root.querySelectorAll("[data-dms-mockup-new-summary-document]"),
  ].map((item) => item.textContent ?? "");
  expect(documents).toHaveLength(2);
  expect(documents[0]).toContain("rows.csv");
  expect(documents[1]).toContain("brief.pdf");
  expect(documents[1]).toContain("2 KB");
});

it("shows no database and no table without the assistant, and the page still creates (fails on a database status invented without the builder, or a form blocked by it)", async () => {
  const assistant = reactive({ isAvailable: false, startConversation });
  const root = await mountNewPage({ assistant });

  expect(statuses(root)).toMatchObject({ database: "none" });
  expect(root.querySelector("[data-dms-mockup-new-summary-tables]")).toBeNull();
  await type(root, TITLE, "Desk");
  expect(
    root.querySelector<HTMLButtonElement>("[data-dms-mockup-new-create]")
      ?.disabled,
  ).toBe(false);
});

it("lists a project connection's tables with their fields and links, drops one once it is unticked, and says when they could not be read (fails on a table invented, an unticked one still shown, or a failed read shown as ready)", async () => {
  routeBuilder({
    connections: [
      { id: "erp", engine: "postgres", database: "erp" },
      { id: "crm", engine: "postgres", database: "crm" },
    ],
    existing: {
      erp: {
        mapped: [
          resource("orders", true, "fact", "Orders", [
            field("id"),
            field("customer_id", "customers"),
            field("total"),
          ]),
          resource("customers", true, "fact", "Customers", [field("id")]),
        ],
      },
      crm: { fails: true },
    },
  });
  const root = await mountNewPage({ assistant: availableAssistant() });
  await settle();

  await pickSource(root, ERP);
  await settle();
  expect(statuses(root)).toMatchObject({ database: "ready" });
  expect(tableCards(root)).toEqual([
    "orders / 3 fields / Linked to customers",
    "customers / 1 field / Linked to orders",
  ]);

  const customers = root.querySelector(
    '[data-dms-mockup-new-database-screen="customers"]',
  );
  if (!(customers instanceof HTMLInputElement)) throw new Error("no table");
  customers.checked = false;
  customers.dispatchEvent(new Event("change"));
  await settle();
  expect(tableCards(root)).toEqual(["orders / 3 fields / Linked to customers"]);

  await pickSource(root, "crm · postgres · crm");
  await settle();
  expect(statuses(root)).toMatchObject({ database: "not_read" });
  expect(tableCards(root)).toEqual([]);
});

it("lists the new database's ticked tables once its analysis ends, and no database again when it is reset (fails on tables missing from the column, or kept after Start over)", async () => {
  routeBuilder();
  const root = await mountNewPage({ assistant: availableAssistant() });
  await settle();

  await pickSource(root, "Connect a new database…");
  expect(statuses(root)).toMatchObject({ database: "waiting" });
  await type(root, URL_INPUT, URL_TYPED);
  await click(root.querySelector(CONNECT) ?? root);
  await settle();

  expect(statuses(root)).toMatchObject({ database: "ready" });
  expect(tableCards(root)).toEqual([
    "orders / 3 fields / Linked to customers, order_items",
    "customers / 2 fields / Linked to orders",
  ]);

  await click(
    root.querySelector("[data-dms-mockup-new-database-reset]") ?? root,
  );
  expect(statuses(root)).toMatchObject({ database: "waiting" });
  expect(tableCards(root)).toEqual([]);
});
