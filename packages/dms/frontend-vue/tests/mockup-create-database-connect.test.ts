import { effectScope, watch, type EffectScope } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDatabaseApi } from "../layers/dms-ui/app/entries/mockups/database/api";
import {
  useDatabaseConnect,
  type DatabaseConnect,
} from "../layers/dms-ui/app/entries/mockups/database/connectFlow";
import {
  fakeBuilder,
  fakeClock,
  PASSWORD,
  URL_TYPED,
  type BuilderScript,
} from "./helpers/fake-builder";

let scope: EffectScope | undefined;

function start(
  script: BuilderScript = {},
  clock: Pick<ReturnType<typeof fakeClock>, "now" | "sleep"> = fakeClock(),
) {
  const builder = fakeBuilder(script);
  scope = effectScope();
  const flow = scope.run(() =>
    useDatabaseConnect(createDatabaseApi(builder.fetch), clock),
  );
  if (!flow) throw new Error("no flow");
  return { builder, clock, flow };
}

/** The phase once it is one of `kinds`, a wait that never hangs the test. */
async function reach(flow: DatabaseConnect, ...kinds: string[]) {
  await vi.waitFor(() => expect(kinds).toContain(flow.phase.value.kind));
  return flow.phase.value;
}

afterEach(() => {
  scope?.stop();
  vi.restoreAllMocks();
});

describe("what is sent", () => {
  it("sends the owner header on the check, the write and the analysis, and on no read (fails on a route that answers 403 for want of the header, or a header sent where it is not asked)", async () => {
    const { builder, flow } = start();

    await flow.connect("postgres", URL_TYPED);
    await reach(flow, "analysed");

    const posts = builder.calls.filter((call) => call.method === "POST");
    expect(posts.map((call) => call.path)).toEqual([
      "/database/connections/check",
      "/database/project",
      "/database/analyse",
    ]);
    for (const call of posts) {
      expect(call.headers, call.path).toEqual({ "x-dms-ui-assistant": "1" });
    }
    for (const call of builder.calls.filter((call) => call.method === "GET")) {
      expect(call.headers, call.path).toBeUndefined();
    }
  });

  it("checks the URL live before anything is written, and writes only what the check allows (fails on a write that comes before, or without, the check)", async () => {
    const { builder, flow } = start();

    await flow.connect("postgres", URL_TYPED);
    await reach(flow, "analysed");

    const order = builder.calls.map((call) => `${call.method} ${call.path}`);
    expect(order.indexOf("POST /database/connections/check")).toBeLessThan(
      order.indexOf("POST /database/project"),
    );
    expect(builder.to("POST", "/database/connections/check")[0]?.body).toEqual({
      engine: "postgres",
      url: URL_TYPED,
    });
  });

  it("writes the driver, the tables module, the catalog connection, dms-database and the pins, with the URL as a variable (fails on a missing step, a connection named after the wrong thing, or a URL left in a step instead of the variable)", async () => {
    const { builder, flow } = start();

    await flow.connect("postgres", URL_TYPED);
    await reach(flow, "analysed");

    const [write] = builder.to("POST", "/database/project");
    expect(write?.body).toMatchObject({
      opts: { dryRun: false },
      variables: [{ name: "BUILDER_DB_SHOP_URL", value: URL_TYPED }],
    });
    expect(write?.body).toMatchObject({
      steps: [
        { op: "AddModule", id: "builder-db-shop" },
        { op: "CreateLocalModule", id: "builder-db-shop-tables" },
        { op: "ConfigureModule", id: "dms" },
        { op: "ConfigureModule", id: "dms-database" },
        { op: "ConfigureModule", id: "mailer" },
      ],
    });
    expect(JSON.stringify(write?.body)).toContain(PASSWORD);
    expect(
      JSON.stringify(
        Object.fromEntries(
          Object.entries(write?.body ?? {}).filter(
            ([key]) => key !== "variables",
          ),
        ),
      ),
    ).not.toContain(PASSWORD);
  });
});

describe("a URL pasted with spaces around it", () => {
  it("is checked without them (fails when the check refuses a URL the form accepted)", async () => {
    const { builder, flow } = start();

    await flow.connect("postgres", ` ${URL_TYPED} `);

    expect(
      builder.to("POST", "/database/connections/check")[0]?.body,
    ).toMatchObject({ url: URL_TYPED });
  });
});

describe("the access", () => {
  it("writes a database the account cannot write to read-only, with no choice offered (fails on a read-write offered for an account that cannot write)", async () => {
    const { builder, flow } = start({ access: { canWrite: false } });

    await flow.connect("postgres", URL_TYPED);
    const phase = await reach(flow, "analysed", "choosing");

    expect(phase.kind).toBe("analysed");
    expect(
      JSON.stringify(builder.to("POST", "/database/project")[0]?.body),
    ).toContain('"externalConnections":{"shop":{"access":"read"}}');
    expect(phase).toMatchObject({ access: "read" });
  });

  it("offers the choice when the check says the account can write, writes nothing until it is made, and gives the access chosen (fails on a write before the choice, a choice that is ignored, or one that never is offered)", async () => {
    const { builder, flow } = start({ access: { canWrite: true } });

    await flow.connect("postgres", URL_TYPED);
    const phase = await reach(flow, "choosing");

    expect(phase).toEqual({ kind: "choosing", user: "app" });
    expect(builder.to("POST", "/database/project")).toEqual([]);

    await flow.choose("read-write");
    const done = await reach(flow, "analysed");

    expect(done).toMatchObject({ access: "read-write", connection: "shop" });
    expect(
      JSON.stringify(builder.to("POST", "/database/project")[0]?.body),
    ).toContain('"externalConnections":{"shop":{"access":"read-write"}}');
  });

  it("does not write after the choice is abandoned (fails on a connection written by a start over)", async () => {
    const { builder, flow } = start({ access: { canWrite: true } });
    await flow.connect("postgres", URL_TYPED);
    await reach(flow, "choosing");

    flow.reset();
    await flow.choose("read-write");

    expect(flow.phase.value).toEqual({ kind: "form" });
    expect(builder.to("POST", "/database/project")).toEqual([]);
  });
});

describe("what stops it before anything is written", () => {
  it("stops on a database that cannot be reached, with the reason and the install command the module gives, and writes nothing (fails on a write after a failed check, or a lost install command)", async () => {
    const { builder, flow } = start({
      access: {
        reachable: false,
        canRead: false,
        reason: "ECONNREFUSED",
        install: { package: "pg", command: "pnpm add pg" },
      },
    });

    await flow.connect("postgres", URL_TYPED);

    expect(flow.phase.value).toEqual({
      kind: "failed",
      failure: {
        kind: "unreachable",
        reason: "ECONNREFUSED",
        install: "pnpm add pg",
      },
    });
    expect(builder.to("POST", "/database/project")).toEqual([]);
  });

  it("stops on an account that cannot read (fails on a connection written for a database the DMS cannot read)", async () => {
    const { builder, flow } = start({
      access: { canRead: false, reason: "permission denied" },
    });

    await flow.connect("postgres", URL_TYPED);

    expect(flow.phase.value).toEqual({
      kind: "failed",
      failure: { kind: "cannot-read", reason: "permission denied" },
    });
    expect(builder.to("POST", "/database/project")).toEqual([]);
  });

  it.each([
    ["mongodb", "mongodb"],
    ["mariadb", "mysql"],
  ])(
    "refuses a second engine beside %s, since a project holds one, before it checks anything (fails on a connection to PostgreSQL written beside it)",
    async (listed, existing) => {
      const { builder, flow } = start({
        connections: [{ id: "erp", engine: listed }],
      });

      await flow.connect("postgres", URL_TYPED);

      expect(flow.phase.value).toEqual({
        kind: "failed",
        failure: {
          kind: "other-engine",
          existing,
          requested: "postgres",
        },
      });
      expect(builder.to("POST", "/database/connections/check")).toEqual([]);
    },
  );

  it("stops on an engine the project has no driver for (fails on a write with no driver package to name)", async () => {
    const { builder, flow } = start({ project: { drivers: {} } });

    await flow.connect("postgres", URL_TYPED);

    expect(flow.phase.value).toEqual({
      kind: "failed",
      failure: { kind: "no-driver", engine: "postgres" },
    });
    expect(builder.to("POST", "/database/project")).toEqual([]);
  });

  it("answers a URL it cannot read with a problem, before any request (fails on a request made for a URL of another engine, with no database, or no user)", async () => {
    const { builder, flow } = start();

    expect(await flow.connect("mysql", URL_TYPED)).toEqual({
      kind: "unreadable",
    });
    expect(await flow.connect("postgres", "postgres://app:pw@host/")).toEqual({
      kind: "no-database",
    });
    expect(await flow.connect("postgres", "postgres://host/shop")).toEqual({
      kind: "missing",
      field: "user",
    });
    expect(await flow.connect("postgres", "not a url")).toEqual({
      kind: "unreadable",
    });
    expect(builder.calls).toEqual([]);
    expect(flow.phase.value).toEqual({ kind: "form" });
  });

  it("reports the module's refusal of the write in its own words (fails on a refusal shown as success)", async () => {
    const { flow } = start({ refusal: "antelope.config.ts is not writable" });

    await flow.connect("postgres", URL_TYPED);
    const phase = await reach(flow, "failed");

    expect(phase).toEqual({
      kind: "failed",
      failure: {
        kind: "refused",
        reason: "antelope.config.ts is not writable",
      },
    });
  });
});

describe("a database the project already holds", () => {
  const KNOWN = { modules: ["dms", "dms-database", "builder-db-shop"] };

  it.each(["read", "read-write"] as const)(
    "gets its new URL, then the %s access picked, and nothing else (fails on a choice that is dropped, or a second driver module added)",
    async (access) => {
      const { builder, flow } = start({
        access: { canWrite: true },
        project: KNOWN,
      });

      await flow.connect("postgres", URL_TYPED);
      await reach(flow, "choosing");
      await flow.choose(access);
      const done = await reach(flow, "analysed");

      expect(done).toMatchObject({ access });
      expect(builder.to("POST", "/database/connection/url")[0]?.body).toEqual({
        connection: "shop",
        url: URL_TYPED,
      });
      expect(
        builder.to("POST", "/database/project").map(({ body }) => body),
      ).toEqual([
        {
          steps: [
            {
              op: "ConfigureModule",
              id: "dms-database",
              entry: { config: { externalConnections: { shop: { access } } } },
            },
          ],
          opts: { dryRun: false },
          variables: [],
        },
      ]);
    },
  );

  it("gets its URL alone in a project without dms-database, which has no access to hold", async () => {
    const { builder, flow } = start({
      project: { ...KNOWN, dmsDatabase: undefined },
    });

    await flow.connect("postgres", URL_TYPED);
    await reach(flow, "analysed");

    expect(builder.to("POST", "/database/connection/url")).toHaveLength(1);
    expect(builder.to("POST", "/database/project")).toEqual([]);
  });

  it("reports a refusal of the access in the module's own words (fails on an access shown as given that was not)", async () => {
    const { flow } = start({ project: KNOWN, refusal: "not writable" });

    await flow.connect("postgres", URL_TYPED);

    expect(await reach(flow, "failed", "analysed")).toEqual({
      kind: "failed",
      failure: { kind: "refused", reason: "not writable" },
    });
  });
});

describe("the password", () => {
  it("is in the check and in the write's variable and nowhere else, in no phase and no log (fails on a URL kept in the state, echoed in a message, or logged)", async () => {
    const logged = [
      vi.spyOn(console, "log").mockImplementation(() => undefined),
      vi.spyOn(console, "warn").mockImplementation(() => undefined),
      vi.spyOn(console, "error").mockImplementation(() => undefined),
      vi.spyOn(console, "info").mockImplementation(() => undefined),
    ];
    const { builder, flow } = start({ access: { canWrite: true } });
    const seen: string[] = [];

    await flow.connect("postgres", URL_TYPED);
    seen.push(JSON.stringify(flow.phase.value));
    await flow.choose("read");
    const done = await reach(flow, "analysed");
    seen.push(JSON.stringify(done));

    expect(seen.join("")).not.toContain(PASSWORD);
    for (const call of builder.calls) {
      const holds = JSON.stringify(call).includes(PASSWORD);
      expect(holds, `${call.method} ${call.path}`).toBe(
        call.method === "POST" &&
          (call.path === "/database/connections/check" ||
            call.path === "/database/project"),
      );
    }
    for (const spy of logged) expect(spy).not.toHaveBeenCalled();
  });

  it("is dropped with the form when the connection is started over (fails on a URL still held by a flow that was reset, which a later choose would write)", async () => {
    const { builder, flow } = start({ access: { canWrite: true } });
    await flow.connect("postgres", URL_TYPED);
    await reach(flow, "choosing");

    flow.reset();
    await flow.choose("read");

    expect(builder.to("POST", "/database/project")).toEqual([]);
  });
});

describe("the project's reload", () => {
  it("waits while the project is down after the write, and goes on once it answers (fails on a failure shown for a project that is only restarting)", async () => {
    const { builder, flow } = start({ downReads: 3 });

    await flow.connect("postgres", URL_TYPED);
    const done = await reach(flow, "analysed");

    expect(done.kind).toBe("analysed");
    expect(builder.to("GET", "/database/reload").length).toBeGreaterThan(3);
  });

  it("gives up with a clear message when the project does not come back in three minutes, and does not hang (fails on a wait with no end)", async () => {
    const { flow } = start({ downReads: Number.POSITIVE_INFINITY });

    await flow.connect("postgres", URL_TYPED);
    const phase = await reach(flow, "failed");

    expect(phase).toEqual({ kind: "failed", failure: { kind: "gave-up" } });
  });

  it("says a restart is needed when the project answers without having loaded the connection, then gives up instead of waiting for ever (fails on a connection that never loads with no hint that it needs a restart, or a wait with no end)", async () => {
    const { flow } = start({ neverLoads: true });
    const seen: string[] = [];
    scope?.run(() =>
      watch(
        flow.phase,
        (phase) => {
          if (phase.kind === "following") seen.push(phase.progress.kind);
        },
        { flush: "sync" },
      ),
    );

    await flow.connect("postgres", URL_TYPED);
    const done = await reach(flow, "failed");

    expect(done).toEqual({ kind: "failed", failure: { kind: "gave-up" } });
    expect(seen).toContain("restart");
    expect(seen.indexOf("reloading")).toBeLessThan(seen.indexOf("restart"));
  });

  it("stops following when its scope ends (fails on a poll that goes on after the form closed)", async () => {
    const { builder, flow } = start(
      { neverLoads: true },
      {
        now: Date.now,
        sleep: (ms) => new Promise((go) => setTimeout(go, ms / 100)),
      },
    );
    await flow.connect("postgres", URL_TYPED);
    await vi.waitFor(() =>
      expect(builder.to("GET", "/database/reload").length).toBeGreaterThan(2),
    );

    scope?.stop();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const settled = builder.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(builder.calls.length).toBe(settled);
  });
});

describe("the analysis", () => {
  it("follows it while it runs, then proposes the screens it found with the proposed ones ticked, a link table left out and a question's table unticked (fails on a stats-only table offered as a screen, a proposal that is not ticked, or a title left blank)", async () => {
    const { flow } = start({ runningReads: 2 });

    await flow.connect("postgres", URL_TYPED);
    const done = await reach(flow, "analysed");

    expect(done).toEqual({
      kind: "analysed",
      connection: "shop",
      access: "read",
      tables: 4,
      screens: [
        { relation: "orders", title: "Orders", ticked: true },
        { relation: "customers", title: "customers", ticked: true },
        { relation: "audit_log", title: "Audit log", ticked: false },
      ],
    });
  });

  it("answers the schemas question with public, once (fails on an analysis that never starts, or one restarted in a loop)", async () => {
    const { builder, flow } = start({
      proposal: {
        connection: "shop",
        module: "builder-db-shop-tables",
        resources: [],
        mapped: [],
        open: [
          {
            id: "schemas",
            kind: "schemas",
            options: [
              { value: "audit", title: "audit (2)" },
              { value: "public", title: "public (9)" },
            ],
          },
        ],
      },
    });

    await flow.connect("postgres", URL_TYPED);
    await vi.waitFor(() =>
      expect(builder.to("POST", "/database/analyse").length).toBe(2),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(
      builder.to("POST", "/database/analyse").map((call) => call.body),
    ).toEqual([
      { connection: "shop", module: "builder-db-shop-tables" },
      {
        connection: "shop",
        module: "builder-db-shop-tables",
        schemas: ["public"],
      },
    ]);
  });

  it("stops on an analysis that failed, with its error (fails on a wait for an analysis that will never be ready)", async () => {
    const { flow } = start({ analysisError: "statement timeout" });

    await flow.connect("postgres", URL_TYPED);
    const phase = await reach(flow, "failed");

    expect(phase).toEqual({
      kind: "failed",
      failure: { kind: "analysis", reason: "statement timeout" },
    });
  });

  it("stops on a database with no table to draw (fails on an empty list of screens shown as a success)", async () => {
    const { flow } = start({
      proposal: {
        connection: "shop",
        module: "builder-db-shop-tables",
        resources: [],
        mapped: [],
        open: [],
      },
    });

    await flow.connect("postgres", URL_TYPED);
    const phase = await reach(flow, "failed");

    expect(phase).toEqual({ kind: "failed", failure: { kind: "empty" } });
  });
});
