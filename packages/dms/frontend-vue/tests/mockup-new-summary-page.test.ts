// @vitest-environment jsdom
import { nextTick, reactive } from "vue";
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
const ERP = "erp";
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

/** The parts the column checks as ready, in its order. */
const readyParts = (root: HTMLElement) =>
  [
    ...root.querySelectorAll<HTMLElement>(
      '[data-dms-mockup-new-summary-ready="true"]',
    ),
  ].map((item) => item.dataset.dmsMockupNewSummaryPart);

/** What the ring says: its count, its heading and the sentence under it. */
const ring = (root: HTMLElement) => ({
  count: text(root, "[data-dms-mockup-new-summary-ring]"),
  level: root.querySelector<HTMLElement>("[data-dms-mockup-new-summary-level]")
    ?.dataset.dmsMockupNewSummaryLevel,
  next: text(root, "[data-dms-mockup-new-summary-next]"),
});

/** What the Database block says when it shows no table; undefined while it shows tables. */
const databaseState = (root: HTMLElement) =>
  root.querySelector<HTMLElement>("[data-dms-mockup-new-summary-database]")
    ?.dataset.dmsMockupNewSummaryDatabase;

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

it("counts out of five from the form alone, asks for the first part missing, and checks each part as it fills in (fails on a count that does not follow the form, a file kept after it is removed, a focus lost with the removed file, or a request called complete without a title)", async () => {
  const root = await mountNewPage();
  expect(readyParts(root)).toEqual([]);
  expect(ring(root)).toEqual({
    count: "0/5",
    level: "incomplete",
    next: "Give the mockup a title.",
  });

  await type(root, DESCRIPTION, "Front desk for a clinic");
  expect(readyParts(root)).toEqual(["title"]);
  expect(ring(root).next).toBe("Say which pages to draw and who uses them.");

  await type(root, DESCRIPTION, TWELVE_WORDS);
  await attach(root, [
    new File(["png"], "sketch.png"),
    new File(["pdf"], "brief.pdf"),
  ]);
  expect(readyParts(root)).toEqual(["title", "request", "images", "documents"]);
  expect(ring(root)).toEqual({
    count: "4/5",
    level: "complete",
    next: "Link a database. The AI draws the pages over your real tables.",
  });
  expect(text(root, '[data-dms-mockup-new-summary-part="images"]')).toBe(
    "Screenshots (1)",
  );

  await type(root, TITLE, " ");
  expect(ring(root)).toMatchObject({ count: "3/5", level: "incomplete" });

  await type(root, TITLE, "Desk");
  const remove = root.querySelector(
    "[data-dms-mockup-new-summary-image] [data-dms-mockup-new-file-remove]",
  );
  expect(remove?.getAttribute("aria-label")).toBe("Remove sketch.png");
  await click(remove ?? root);
  expect(readyParts(root)).toEqual(["title", "request", "documents"]);
  expect(ring(root)).toMatchObject({ count: "3/5", level: "enough" });
  expect(root.querySelector("[data-dms-mockup-new-summary-image]")).toBeNull();
  await nextTick();
  expect(document.activeElement).toBe(
    root.querySelector("[data-dms-mockup-new-summary-add-images]"),
  );
});

it("moves the focus to the remove button now in the removed file's place, else to the one before it (fails on a focus lost with the removed file, or sent back to the first file)", async () => {
  const root = await mountNewPage();
  await attach(root, [
    new File(["a"], "a.pdf"),
    new File(["b"], "b.pdf"),
    new File(["c"], "c.pdf"),
  ]);
  const removeOf = (name: string) =>
    root.querySelector(
      `[data-dms-mockup-new-file-remove][aria-label="Remove ${name}"]`,
    );

  await click(removeOf("b.pdf") ?? root);
  await nextTick();
  expect(document.activeElement).toBe(removeOf("c.pdf"));

  await click(removeOf("c.pdf") ?? root);
  await nextTick();
  expect(document.activeElement).toBe(removeOf("a.pdf"));
});

it("keeps each block when it is empty, says what the AI does without it, and leads to the field that fills it (fails on a block hidden while empty, or an Add or Choose button that leads nowhere)", async () => {
  routeBuilder({
    connections: [{ id: ERP, engine: "postgres", database: ERP }],
  });
  const root = await mountNewPage();
  await settle();

  expect(
    [...root.querySelectorAll("[data-dms-mockup-new-summary-empty]")].map(
      (line) => line.textContent?.trim(),
    ),
  ).toEqual([
    "No screenshot. The AI guesses the layout.",
    "No document. The AI works from your request alone.",
    "No database. The AI makes up sample data.",
  ]);

  const picker = root.querySelector<HTMLInputElement>(
    "[data-dms-mockup-new-dropzone] input[type=file]",
  );
  if (!picker) throw new Error("no picker");
  const opened = vi.spyOn(picker, "click").mockImplementation(() => undefined);
  await click(
    root.querySelector("[data-dms-mockup-new-summary-add-images]") ?? root,
  );
  await click(
    root.querySelector("[data-dms-mockup-new-summary-add-documents]") ?? root,
  );
  expect(opened).toHaveBeenCalledTimes(2);

  const choose = root.querySelector(
    "[data-dms-mockup-new-summary-pick-database]",
  );
  expect(choose?.textContent?.trim()).toBe("Choose");
  const scrolled = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    value: scrolled,
    configurable: true,
  });
  try {
    await click(choose ?? root);
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
  expect(scrolled).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(
    root.querySelector("[data-dms-mockup-new-database-source]"),
  );
});

it("tells the assistant's next steps from the own agent's (fails on steps that send the developer to copy a request the assistant already has)", async () => {
  const assistant = reactive({ isAvailable: false, startConversation });
  const root = await mountNewPage({ assistant });
  const steps = () => text(root, "[data-dms-mockup-new-summary-steps]");
  expect(steps()).toContain("You copy the request the viewer shows");

  assistant.isAvailable = true;
  await nextTick();
  expect(steps()).toContain("The AI asks its questions");
  expect(steps()).not.toContain("copy");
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

it("shows no database and no table while the builder's routes are missing, and the page still creates (fails on a database status invented without the builder, or a form blocked by it)", async () => {
  routeBuilder({ connectionsFail: "missing" });
  const root = await mountNewPage();
  await settle();

  expect(readyParts(root)).not.toContain("database");
  expect(databaseState(root)).toBe("none");
  expect(root.querySelector("[data-dms-mockup-new-summary-table]")).toBeNull();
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
  expect(readyParts(root)).toContain("database");
  expect(text(root, "[data-dms-mockup-new-summary-tables] h3")).toBe(
    "Database erp",
  );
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

  await pickSource(root, "crm");
  await settle();
  expect(readyParts(root)).not.toContain("database");
  expect(databaseState(root)).toBe("not_read");
  await type(root, DESCRIPTION, TWELVE_WORDS);
  await attach(root, [new File(["p"], "a.png"), new File(["d"], "b.pdf")]);
  expect(ring(root)).toMatchObject({
    count: "4/5",
    next: "The tables could not be read. The AI gets the connection alone.",
  });
  expect(tableCards(root)).toEqual([]);
});

it("lists the new database's ticked tables once its analysis ends, and no database again when it is reset (fails on tables missing from the column, or kept after Start over)", async () => {
  routeBuilder();
  const root = await mountNewPage({ assistant: availableAssistant() });
  await settle();

  await pickSource(root, "Connect a new database…");
  expect(databaseState(root)).toBe("waiting");
  await type(root, URL_INPUT, URL_TYPED);
  await click(root.querySelector(CONNECT) ?? root);
  await settle();

  expect(readyParts(root)).toContain("database");
  expect(tableCards(root)).toEqual([
    "orders / 3 fields / Linked to customers, order_items",
    "customers / 2 fields / Linked to orders",
  ]);

  await click(
    root.querySelector("[data-dms-mockup-new-database-reset]") ?? root,
  );
  expect(databaseState(root)).toBe("waiting");
  expect(tableCards(root)).toEqual([]);
});
