// @vitest-environment jsdom
import { nextTick } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  authFetch,
  availableAssistant,
  click,
  mountNewPage,
  navigateTo,
  startConversation,
  type,
} from "./helpers/mockup-cards-runtime";
import {
  FakeBuilder,
  field,
  PASSWORD,
  PROPOSAL,
  resource,
  URL_TYPED,
  type BuilderScript,
} from "./helpers/fake-builder";
import {
  pickSource,
  settleDatabaseTimers as settle,
} from "./helpers/mockup-new-database";

const SECTION = "[data-dms-mockup-new-database]";
const SOURCE = "[data-dms-mockup-new-database-source]";
const URL_INPUT = "[data-dms-mockup-new-database-url]";
const CONNECT = "[data-dms-mockup-new-database-connect-button]";
const CREATE = "[data-dms-mockup-new-create]";
const FORM = "[data-dms-mockup-new-page]";

let builder: FakeBuilder;

/** Routes the builder's paths to the fake and the mockups API to a created mockup. */
function route(script: BuilderScript = {}) {
  builder = new FakeBuilder(script);
  authFetch.mockImplementation(async (url, options) => {
    if (url.startsWith("/api/builder")) return builder.answer(url, options);
    return { name: "shop-2", references: [] };
  });
}

const builderCalls = () =>
  authFetch.mock.calls.filter(([url]) => url.startsWith("/api/builder"));

async function openForm(): Promise<HTMLElement> {
  const root = await mountNewPage({ assistant: availableAssistant() });
  await settle();
  return root;
}

async function submit(root: HTMLElement): Promise<void> {
  root
    .querySelector(FORM)
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
  await vi.advanceTimersByTimeAsync(0);
  await nextTick();
}

const optionLabels = (root: HTMLElement) =>
  [...(root.querySelector(SOURCE)?.querySelectorAll("option") ?? [])].map(
    (option) => option.textContent?.trim(),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it("sends no request to the builder when no assistant takes the request, and shows no section (fails on a connections list read for a page that does not draw the database)", async () => {
  route();
  const root = await mountNewPage();
  await settle();

  expect(root.querySelector(SECTION)).toBeNull();
  expect(builderCalls()).toEqual([]);
});

it("offers the project's connections that answer, and a new one, with no database as the default (fails on a connection that failed offered as one to draw over, or a default that is not None)", async () => {
  route({
    connections: [
      { id: "erp", engine: "postgres", database: "erp" },
      { id: "legacy", engine: "mariadb", database: "shop_2019" },
      { id: "broken", error: "timeout" },
    ],
  });
  const root = await openForm();

  const select = root.querySelector(SOURCE);
  expect(select).toBeInstanceOf(HTMLSelectElement);
  expect(optionLabels(root)).toEqual([
    "No database",
    "erp",
    "legacy",
    "Connect a new database…",
  ]);
  expect(
    [...root.querySelectorAll<HTMLElement>("option[data-description]")].map(
      (option) => option.dataset.description,
    ),
  ).toEqual(["PostgreSQL", "MySQL / MariaDB database shop_2019"]);
  expect(select instanceof HTMLSelectElement && select.selectedIndex).toBe(0);
  expect(builderCalls().map(([url]) => url)).toEqual([
    "/api/builder/database/connections",
  ]);
});

it("hides the section when the builder does not answer, and still creates (fails on a section drawn over routes that are off, or a form blocked by it)", async () => {
  route({ connectionsFail: true });
  const root = await openForm();

  expect(root.querySelector(SECTION)).toBeNull();
  await type(root, "[data-dms-mockup-new-title]", "Shop");
  await submit(root);

  expect(startConversation).toHaveBeenCalledOnce();
  expect(navigateTo).toHaveBeenCalledOnce();
});

it("sends no request to the builder in production, and shows no section (fails on a database offered, or read, in a build that is not for development)", async () => {
  vi.stubEnv("DEV", false);
  route();
  const root = await openForm();

  expect(root.querySelector(SECTION)).toBeNull();
  expect(builderCalls()).toEqual([]);
});

it("draws the mockup over a connection of the project with the access chosen, and the request names both (fails on a connection left out of the create call, an access that is not the one picked, or a prompt that does not name them)", async () => {
  route({ connections: [{ id: "erp", engine: "postgres", database: "erp" }] });
  const root = await openForm();
  await type(root, "[data-dms-mockup-new-title]", "Shop");

  await pickSource(root, "erp");
  await click(
    root.querySelector(
      '[data-dms-mockup-new-database-access] [data-radio="read-write"]',
    ) ?? root,
  );
  await submit(root);

  const create = authFetch.mock.calls.find(([url]) => url === "/api/mockup");
  expect(create?.[1]?.body).toEqual({
    title: "Shop",
    connection: { id: "erp", access: "read-write" },
  });
  expect(startConversation.mock.calls[0]?.[0]).toContain(
    "connection erp, access read-write",
  );
});

it("reads a project connection's tables, every one ticked, and only the ticked ones reach the request, with no row and no analysis asked for (fails on an existing connection left unread, an unticked table sent, or a read that writes or analyses)", async () => {
  route({
    connections: [{ id: "erp", engine: "postgres", database: "erp" }],
    existing: {
      erp: {
        mapped: [
          resource("invoices", true, "fact", "Invoices", [
            field("id"),
            field("order_id", "orders"),
          ]),
        ],
        proposal: { ...PROPOSAL, connection: "erp" },
      },
    },
  });
  const root = await openForm();
  await type(root, "[data-dms-mockup-new-title]", "Shop");

  await pickSource(root, "erp");
  await settle();

  const box = (relation: string) => {
    const found = root.querySelector(
      `[data-dms-mockup-new-database-screen="${relation}"]`,
    );
    return found instanceof HTMLInputElement ? found : undefined;
  };
  for (const relation of ["invoices", "orders", "customers", "audit_log"]) {
    expect(box(relation)?.checked).toBe(true);
  }
  expect(box("order_items")).toBeUndefined();
  const customers = box("customers");
  if (!customers) throw new Error("no table");
  customers.checked = false;
  customers.dispatchEvent(new Event("change"));
  await nextTick();
  await submit(root);

  const prompt = startConversation.mock.calls[0]?.[0] ?? "";
  expect(prompt).toContain(
    "Screens to draw from its tables: invoices, orders, audit_log.",
  );
  expect(prompt).not.toContain("customers");
  expect(builder.calls.map(({ method, path }) => `${method} ${path}`)).toEqual(
    expect.arrayContaining([
      "GET /database/connection",
      "GET /database/mapping",
      "GET /database/analysis",
    ]),
  );
  expect(builder.calls.filter(({ method }) => method !== "GET")).toEqual([]);
});

it("says a project connection's tables could not be read, and still creates over it (fails on a failed read that blocks Create or is not shown)", async () => {
  route({
    connections: [{ id: "erp", engine: "postgres", database: "erp" }],
    existing: { erp: { fails: true } },
  });
  const root = await openForm();
  await type(root, "[data-dms-mockup-new-title]", "Shop");

  await pickSource(root, "erp");
  await settle();

  expect(
    root.querySelector("[data-dms-mockup-new-database-tables-failed]")
      ?.textContent,
  ).toContain("The tables could not be read.");
  expect(root.querySelector<HTMLButtonElement>(CREATE)?.disabled).toBe(false);
  await submit(root);

  const create = authFetch.mock.calls.find(([url]) => url === "/api/mockup");
  expect(create?.[1]?.body).toEqual({
    title: "Shop",
    connection: { id: "erp", access: "read" },
  });
  expect(startConversation.mock.calls[0]?.[0]).not.toContain("Screens");
});

it("shows the access the project gives the connection picked, beside what the choice does (fails on a choice that reads as the connection's own access, or on the access of another connection)", async () => {
  route({
    connections: [
      { id: "erp", access: "read-write" },
      { id: "crm", access: "read" },
      { id: "old" },
    ],
  });
  const root = await openForm();
  const now = () =>
    root.querySelector("[data-dms-mockup-new-database-access-now]")
      ?.textContent;
  const effect = () =>
    root
      .querySelector("[data-dms-mockup-new-database-access-effect]")
      ?.textContent?.trim();

  await pickSource(root, "erp");
  expect(now()).toContain("Read and write");
  expect(effect()).toBe(
    "Your choice goes into the mockup and the request to the agent. It does not change the connection.",
  );

  await pickSource(root, "crm");
  expect(now()).toContain("Read only");

  await pickSource(root, "old");
  expect(now()).toBeUndefined();
  expect(effect()).toContain("does not change the connection");
});

it("connects a new database from the form, then draws the mockup over it with the screens ticked (fails on a connection and screens lost on the way to the request, a URL that stays in the form, or a screen that is not the one ticked)", async () => {
  route();
  const root = await openForm();
  await type(root, "[data-dms-mockup-new-title]", "Shop");

  await pickSource(root, "Connect a new database…");
  const input = root.querySelector(URL_INPUT);
  expect(input?.getAttribute("type")).toBe("password");
  expect(input?.getAttribute("autocomplete")).toBe("off");
  await type(root, URL_INPUT, URL_TYPED);
  await click(root.querySelector(CONNECT) ?? root);
  await settle();

  expect(root.querySelector(URL_INPUT)).toBeNull();
  expect(root.innerHTML).not.toContain(PASSWORD);
  expect(
    root.querySelector("[data-dms-mockup-new-database-screens]"),
  ).not.toBeNull();
  const ticked = (relation: string) => {
    const box = root.querySelector(
      `[data-dms-mockup-new-database-screen="${relation}"]`,
    );
    return box instanceof HTMLInputElement ? box : undefined;
  };
  expect(ticked("orders")?.checked).toBe(true);
  expect(ticked("customers")?.checked).toBe(true);
  expect(ticked("audit_log")?.checked).toBe(false);
  expect(ticked("order_items")).toBeUndefined();

  const customers = ticked("customers");
  const auditLog = ticked("audit_log");
  if (!customers || !auditLog) throw new Error("no screen");
  customers.checked = false;
  customers.dispatchEvent(new Event("change"));
  auditLog.checked = true;
  auditLog.dispatchEvent(new Event("change"));
  await nextTick();
  await submit(root);

  const create = authFetch.mock.calls.find(([url]) => url === "/api/mockup");
  expect(create?.[1]?.body).toEqual({
    title: "Shop",
    connection: { id: "shop", access: "read" },
  });
  const prompt = startConversation.mock.calls[0]?.[0] ?? "";
  expect(prompt).toContain("connection shop, access read.");
  expect(prompt).toContain("orders, audit_log");
  expect(prompt).not.toContain("customers");
  expect(prompt).not.toContain(PASSWORD);
});

it("waits for the new database before it creates, and says why (fails on a mockup created with no database after one was chosen)", async () => {
  route();
  const root = await openForm();
  await type(root, "[data-dms-mockup-new-title]", "Shop");

  expect(root.querySelector(CREATE)?.hasAttribute("disabled")).toBe(false);
  await pickSource(root, "Connect a new database…");

  expect(root.querySelector(CREATE)?.hasAttribute("disabled")).toBe(true);
  expect(
    root.querySelector("[data-dms-mockup-new-database-pending]"),
  ).not.toBeNull();
  root
    .querySelector(FORM)
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
  await nextTick();
  expect(authFetch.mock.calls.some(([url]) => url === "/api/mockup")).toBe(
    false,
  );

  await pickSource(root, "No database");
  expect(root.querySelector(CREATE)?.hasAttribute("disabled")).toBe(false);
});

it("offers read-write only to an account the live check says can write (fails on a read-write button for a read-only account, or none for one that can write)", async () => {
  for (const canWrite of [false, true]) {
    route({ access: { canWrite } });
    const root = await openForm();
    await pickSource(root, "Connect a new database…");
    await type(root, URL_INPUT, URL_TYPED);
    await click(root.querySelector(CONNECT) ?? root);
    await settle();

    const chooser = root.querySelectorAll(
      "[data-dms-mockup-new-database-choose]",
    );
    expect(
      [...chooser].map((button) =>
        button.getAttribute("data-dms-mockup-new-database-choose"),
      ),
    ).toEqual(canWrite ? ["read", "read-write"] : []);
  }
});

it("keeps the URL in the form and shows why when the database cannot be reached, with the install command (fails on a URL cleared by a check that failed, or a failure with no message)", async () => {
  route({
    access: {
      reachable: false,
      canRead: false,
      reason: "ECONNREFUSED",
      install: { package: "pg", command: "pnpm add pg" },
    },
  });
  const root = await openForm();
  await pickSource(root, "Connect a new database…");
  await type(root, URL_INPUT, URL_TYPED);

  await click(root.querySelector(CONNECT) ?? root);
  await settle();

  const url = root.querySelector(URL_INPUT);
  expect(url instanceof HTMLInputElement && url.value).toBe(URL_TYPED);
  expect(
    root.querySelector("[data-dms-mockup-new-database-failure]")?.textContent,
  ).toContain("ECONNREFUSED");
  expect(
    root
      .querySelector("[data-dms-mockup-new-database-install]")
      ?.textContent?.trim(),
  ).toBe("pnpm add pg");
  expect(builder.to("POST", "/database/project")).toEqual([]);
});

it("clears the URL when the connection is started over (fails on a password that comes back in the form after Start over)", async () => {
  route();
  const root = await openForm();
  await pickSource(root, "Connect a new database…");
  await type(root, URL_INPUT, URL_TYPED);
  await click(root.querySelector(CONNECT) ?? root);
  await settle();

  await click(
    root.querySelector("[data-dms-mockup-new-database-reset]") ?? root,
  );

  const url = root.querySelector(URL_INPUT);
  expect(url instanceof HTMLInputElement && url.value).toBe("");
});

it("tells a URL that cannot be read before any request, until another engine is picked (fails on a request made for a URL of another engine, or a MySQL URL still refused once MySQL is picked)", async () => {
  route();
  const root = await openForm();
  await pickSource(root, "Connect a new database…");
  const before = builderCalls().length;

  await type(root, URL_INPUT, "mysql://app:pw@db/shop");
  await click(root.querySelector(CONNECT) ?? root);
  await settle();

  expect(builderCalls()).toHaveLength(before);
  expect(root.querySelector(URL_INPUT)).not.toBeNull();
  expect(root.textContent).toContain("This is not a PostgreSQL URL.");

  const engine = root.querySelector("[data-dms-mockup-new-database-engine]");
  if (!(engine instanceof HTMLSelectElement)) throw new Error("no engine");
  engine.selectedIndex = [...engine.options].findIndex(
    ({ textContent }) => textContent?.trim() === "MySQL / MariaDB",
  );
  engine.dispatchEvent(new Event("change"));
  await nextTick();
  expect(root.textContent).not.toContain("This is not a");
});
