// @vitest-environment jsdom
import { nextTick, reactive } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  authFetch,
  availableAssistant,
  click,
  mountNewPage,
  startConversation,
  text,
} from "./helpers/mockup-cards-runtime";
import { fakeBuilder, URL_TYPED } from "./helpers/fake-builder";
import type { DatabaseConnection } from "../layers/dms-ui/app/entries/mockups/database/types";

const SUMMARY = "[data-dms-mockup-new-summary]";
const ROW = "data-dms-mockup-new-summary";
const TITLE = "[data-dms-mockup-new-title]";
const DESCRIPTION = "[data-dms-mockup-new-description]";
const FILE_INPUT = "[data-dms-mockup-new-dropzone] input[type=file]";
const SOURCE = "[data-dms-mockup-new-database-source]";
const URL_INPUT = "[data-dms-mockup-new-database-url]";
const CONNECT = "[data-dms-mockup-new-database-connect-button]";
const row = (name: string) => `[${ROW}-${name}]`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function type(
  root: HTMLElement,
  selector: string,
  value: string,
): Promise<void> {
  const field = root.querySelector(selector);
  if (!(
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
  )) {
    throw new TypeError(`no field ${selector}`);
  }
  field.value = value;
  field.dispatchEvent(new Event("input"));
  await nextTick();
}

async function attach(root: HTMLElement, files: File[]): Promise<void> {
  const input = root.querySelector(FILE_INPUT);
  if (!(input instanceof HTMLInputElement)) throw new Error("no file input");
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
  await nextTick();
}

function pickSource(root: HTMLElement, label: string): Promise<void> {
  const select = root.querySelector(SOURCE);
  if (!(select instanceof HTMLSelectElement)) throw new Error("no select");
  const index = [...select.options].findIndex(
    (option) => option.textContent?.trim() === label,
  );
  if (index < 0) throw new Error(`no option ${label}`);
  select.selectedIndex = index;
  select.dispatchEvent(new Event("change"));
  return nextTick();
}

async function settle(): Promise<void> {
  for (let step = 0; step < 6; step += 1) {
    await vi.advanceTimersByTimeAsync(1000);
  }
  await nextTick();
}

function routeBuilder(connections: DatabaseConnection[] = []) {
  const builder = fakeBuilder({ connections });
  authFetch.mockImplementation(async (url, options) =>
    url.startsWith("/api/builder")
      ? builder.answer(url, options)
      : { name: "x", references: [] },
  );
}

it("draws the column beside the form, after it in the document so a narrow screen shows it below, with the form's fields unchanged (fails on a column drawn above the form or a form that lost a field)", async () => {
  const root = await mountNewPage();

  const form = root.querySelector("[data-dms-mockup-new-page]");
  const summary = root.querySelector(SUMMARY);
  expect(summary).not.toBeNull();
  expect(
    form &&
      summary &&
      form.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(summary?.closest("[data-dms-mockup-new-page]")).toBeNull();
  for (const field of [
    DESCRIPTION,
    TITLE,
    "[data-dms-mockup-new-files]",
    "[data-dms-mockup-new-cancel]",
    "[data-dms-mockup-new-create]",
  ]) {
    expect(form?.querySelector(field)).not.toBeNull();
  }
});

it("follows the title and the description as they are typed: the proposed title first, the typed one once typed over (fails on a name frozen at mount or one that keeps following the description after the title is typed)", async () => {
  const root = await mountNewPage();
  expect(text(root, row("name"))).toContain("Give it a title.");
  expect(root.querySelector(row("folder"))).toBeNull();

  await type(
    root,
    DESCRIPTION,
    "Front desk for a clinic, with a page of visits",
  );
  expect(text(root, row("name"))).toContain("Front desk for a clinic");
  expect(text(root, row("folder"))).toContain(
    "mockups/front-desk-for-a-clinic/",
  );

  await type(root, TITLE, "Équipe café");
  await type(root, DESCRIPTION, "Something else entirely");
  expect(text(root, row("name"))).toContain("Équipe café");
  expect(text(root, row("folder"))).toContain("mockups/equipe-cafe/");
  expect(text(root, row("folder"))).toContain(
    "A number is added if this folder already exists.",
  );
});

it("counts the words and the attached files by type, and drops a file when it is removed (fails on a count that ignores the files or keeps a removed one)", async () => {
  const root = await mountNewPage();
  await type(root, DESCRIPTION, "one two three");

  await attach(root, [
    new File(["a"], "sketch.png"),
    new File(["b"], "brief.pdf"),
    new File(["c"], "rows.csv"),
  ]);

  const source = text(root, row("source"));
  expect(source).toContain("3 words of description");
  expect(source).toContain("1 image");
  expect(source).toContain("1 PDF");
  expect(source).toContain("1 other file");

  await click(root.querySelector("[data-dms-mockup-new-file-remove]") ?? root);
  expect(text(root, row("source"))).not.toContain("image");
});

it("says the mockup is drawn from nothing yet before a word or a file, and stops once one is there (fails on an empty row under Drawn from)", async () => {
  const root = await mountNewPage();
  expect(text(root, row("source"))).toContain(
    "Nothing yet: describe it or attach files.",
  );

  await type(root, DESCRIPTION, "one");

  expect(text(root, row("source"))).not.toContain("Nothing yet");
  expect(text(root, row("source"))).toContain("1 word of description");
});

it("says the own agent draws it, with the prompt steps, when no assistant is connected, and the assistant's when it is (fails on the assistant wording without an assistant, or a column that stays on the own-agent wording after sign-in)", async () => {
  const assistant = reactive({ isAvailable: false, startConversation });
  routeBuilder();
  const root = await mountNewPage({ assistant });

  expect(text(root, row("by"))).toContain("Your own coding agent");
  expect(text(root, row("next"))).toContain("Copy it into your coding agent");

  assistant.isAvailable = true;
  await nextTick();

  expect(text(root, row("by"))).toContain("The DMS assistant");
  expect(text(root, row("next"))).toContain("the assistant gets your request");
  expect(text(root, row("next"))).not.toContain("coding agent");
});

it("tips a short description, then a long one that names no page, then nothing once it names one (fails on a tip kept after the description says `pages`, or no tip for a short description)", async () => {
  const root = await mountNewPage();
  const tip = row("tip");
  await type(root, DESCRIPTION, "Orders");
  expect(text(root, tip)).toContain("A longer description");

  const filler =
    "a back office to follow the daily orders of the shop and its team";
  await type(root, DESCRIPTION, filler);
  expect(text(root, tip)).toContain("Say which pages to draw");

  await type(root, DESCRIPTION, `${filler} with two pages`);
  expect(root.querySelector(tip)).toBeNull();
});

it("shows the connection alone for a project's connection, with no table count (fails on a count invented without a request)", async () => {
  routeBuilder([{ id: "erp", engine: "postgres", database: "erp" }]);
  const root = await mountNewPage({ assistant: availableAssistant() });
  await settle();
  expect(text(root, row("data"))).toContain("No database");

  await pickSource(root, "erp · postgres · erp");

  expect(text(root, row("data"))).toContain("erp");
  expect(text(root, row("data"))).not.toMatch(/table/);
});

it("shows the new database's table count once its analysis ends, and no database again when it is reset (fails on a count missing from the column, or kept after Start over)", async () => {
  routeBuilder();
  const root = await mountNewPage({ assistant: availableAssistant() });
  await settle();

  await pickSource(root, "Connect a new database…");
  expect(text(root, row("data"))).toContain("No database");
  await type(root, URL_INPUT, URL_TYPED);
  await click(root.querySelector(CONNECT) ?? root);
  await settle();

  expect(text(root, row("data"))).toMatch(/shop, \d+ tables?/);

  await click(
    root.querySelector("[data-dms-mockup-new-database-reset]") ?? root,
  );
  expect(text(root, row("data"))).toContain("No database");
});
