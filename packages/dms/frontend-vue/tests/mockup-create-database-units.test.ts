import { describe, expect, it } from "vitest";
import {
  connectionScreens,
  preferredSchemas,
  screensOf,
} from "../layers/dms-ui/app/entries/mockups/database/analysis";
import {
  connectionId,
  connectionUrl,
  connectTarget,
  isConnectTarget,
} from "../layers/dms-ui/app/entries/mockups/database/connectUrl";
import { urlProblemText } from "../layers/dms-ui/app/entries/mockups/database/messages";
import {
  connectSteps,
  connectVariables,
  managedNames,
} from "../layers/dms-ui/app/entries/mockups/database/connectSteps";
import {
  FOLLOW_LIMIT_MS,
  nextStep,
  RELOAD_LIMIT_MS,
  RESTART_AFTER_MS,
  type BuildAnswers,
} from "../layers/dms-ui/app/entries/mockups/database/follow";
import { field, PROPOSAL, resource } from "./helpers/fake-builder";

function target(engine: Parameters<typeof connectTarget>[0], url: string) {
  const answer = connectTarget(engine, url);
  if (!isConnectTarget(answer)) throw new Error(`refused: ${answer.kind}`);
  return answer;
}

describe("reading the typed URL", () => {
  it("names the connection after the database, in lower case without accents, words joined by dashes (fails on an id the builder would not give, which the project would not find again)", () => {
    expect(connectionId("Café  Shop_2")).toBe("cafe-shop-2");
    expect(
      target("postgres", "postgres://app:pw@db/Café Shop").connection,
    ).toBe("cafe-shop");
  });

  it("reads each engine's schemes and no other (fails on a MySQL URL taken for PostgreSQL, or mongodb+srv refused)", () => {
    expect(connectTarget("postgres", "postgresql://u:p@h/db")).toMatchObject({
      engine: "postgres",
    });
    expect(connectTarget("mongodb", "mongodb+srv://u:p@h/db")).toMatchObject({
      engine: "mongodb",
    });
    expect(connectTarget("postgres", "mysql://u:p@h/db")).toEqual({
      kind: "unreadable",
    });
    expect(connectTarget("mysql", "mysql://u:p@h/db")).toMatchObject({
      engine: "mysql",
    });
  });

  it("answers what is missing in a URL that is a URL of the engine (fails on a missing host, user or database that is let through, or a port that is not a number)", () => {
    expect(connectTarget("postgres", "postgres://u:p@h:5432/")).toEqual({
      kind: "no-database",
    });
    expect(connectTarget("postgres", "postgres://h/db")).toEqual({
      kind: "missing",
      field: "user",
    });
    expect(connectTarget("postgres", "postgres://u:p@/db")).toEqual({
      kind: "unreadable",
    });
    expect(connectTarget("postgres", "postgres://u:p@h:port/db")).toEqual({
      kind: "unreadable",
    });
    expect(connectTarget("postgres", "postgres://u:p@h/%%%")).toEqual({
      kind: "unreadable",
    });
    expect(connectTarget("postgres", "postgres://u:p@h/---")).toEqual({
      kind: "no-name",
    });
  });

  it("says a URL names several hosts, with or without their ports, and takes a comma in the password for none (fails when a replica set's URL is called not a MongoDB URL)", () => {
    const several = { kind: "several-hosts" } as const;
    expect(
      connectTarget("mongodb", "mongodb://u:p@a:27017,b:27017/db"),
    ).toEqual(several);
    expect(connectTarget("mongodb", "mongodb://u:p,w@a,b/db?w=1")).toEqual(
      several,
    );
    expect(
      connectTarget("mongodb", "mongodb://u:p,w@a:27017/db"),
    ).toHaveProperty("connection", "db");
    expect(
      connectTarget("mongodb", "mongodb://u:p@a/db?readPreferenceTags=x:1,y:2"),
    ).toHaveProperty("connection", "db");
    expect(connectTarget("mongodb", "postgres://u:p@a,b/db")).toEqual({
      kind: "unreadable",
    });
    expect(urlProblemText((key) => key, several, "mongodb")).toBe(
      "dms.mockup.new_database_url_several_hosts",
    );
  });

  it("rebuilds the URL it writes into .env from the fields, the password encoded and the TLS mode kept (fails on a password that breaks the URL, a lost port, or a dropped sslmode)", () => {
    const { engine, fields } = target(
      "postgres",
      "postgres://app:p%40ss%3Aw%2Frd@db.example.com/shop?sslmode=verify-full&application_name=dms",
    );

    expect(fields.password).toBe("p@ss:w/rd");
    expect(connectionUrl(engine, fields)).toBe(
      "postgres://app:p%40ss%3Aw%2Frd@db.example.com:5432/shop?application_name=dms&sslmode=verify-full",
    );
  });
});

describe("what is written into the project", () => {
  it("writes a mongodb+srv URL with its scheme and no port, also after a field is edited (fails on the URL rewritten as mongodb:// on port 27017, which reaches another server)", () => {
    const typed = "mongodb+srv://u:p%40ss@cluster0.example.net/shop?w=majority";
    const atlas = target("mongodb", typed);

    expect(connectVariables(atlas)[0]?.value).toBe(typed);
    expect(
      connectionUrl(atlas.engine, {
        ...atlas.fields,
        host: "cluster1.example.net",
        port: "27017",
      }),
    ).toBe("mongodb+srv://u:p%40ss@cluster1.example.net/shop?w=majority");
    expect(
      connectVariables(target("mongodb", "mongodb://u:p@h/shop"))[0]?.value,
    ).toBe("mongodb://u:p@h:27017/shop");
  });

  it("keeps every value of a parameter the URL repeats, in order (fails when only the last is written, so the driver loses the order it falls back in)", () => {
    const typed =
      "mongodb://u:p@h:27017/shop?readPreference=secondary&readPreferenceTags=dc%3Any&readPreferenceTags=dc%3Aparis";
    expect(connectVariables(target("mongodb", typed))[0]?.value).toBe(typed);
  });

  it("names the modules and variables after the connection, as the builder does (fails on a name the builder's repair would not recognise)", () => {
    expect(managedNames("shop")).toEqual({
      driverModule: "builder-db-shop",
      tablesModule: "builder-db-shop-tables",
      variable: "BUILDER_DB_SHOP_URL",
      databaseVariable: "BUILDER_DB_SHOP_DATABASE",
    });
  });

  it("writes the database name beside the URL for an engine whose driver reads it apart (fails on a MongoDB connection with no database variable, or one written for PostgreSQL)", () => {
    const mongo = target("mongodb", "mongodb://u:p@h/shop");
    const postgres = target("postgres", "postgres://u:p@h/shop");

    expect(connectVariables(mongo).map(({ name }) => name)).toEqual([
      "BUILDER_DB_SHOP_URL",
      "BUILDER_DB_SHOP_DATABASE",
    ]);
    expect(connectVariables(mongo)[1]?.value).toBe("shop");
    expect(connectVariables(postgres).map(({ name }) => name)).toEqual([
      "BUILDER_DB_SHOP_URL",
    ]);
  });

  it("registers with dms-database only when the project has it and a database of its own, and pins the modules that need it (fails on a dms-database step written for a project without one, or a missing pin)", () => {
    const driver = { package: "@antelopejs/postgres", version: "^0.5.0" };
    const shop = target("postgres", "postgres://u:p@h/shop");
    const project = {
      modules: [],
      self: "dms",
      databasePins: [{ module: "mailer", provider: "mongodb" }],
      drivers: {},
    };

    const without = connectSteps(shop, "read", project, driver);
    const withIt = connectSteps(
      shop,
      "read-write",
      { ...project, dmsDatabase: "dms-database", ownDatabase: "mongodb" },
      driver,
    );

    expect(without.map((step) => step.id)).toEqual([
      "builder-db-shop",
      "builder-db-shop-tables",
      "dms",
      "mailer",
    ]);
    expect(withIt.map((step) => step.id)).toContain("dms-database");
    expect(JSON.stringify(withIt)).toContain('"access":"read-write"');
  });

  it("keeps a raw-client interface a MongoDB driver implements out of core's reach (fails on a driver that offers interface-mongodb to the project)", () => {
    const steps = connectSteps(
      target("mongodb", "mongodb://u:p@h/shop"),
      "read",
      { modules: [], self: "dms", databasePins: [], drivers: {} },
      { package: "@antelopejs/mongodb", version: "^1.0.0" },
    );

    expect(steps[0]).toMatchObject({
      op: "AddModule",
      entry: {
        disabledExports: ["@antelopejs/interface-mongodb"],
        env: {
          url: "BUILDER_DB_SHOP_URL",
          database: "BUILDER_DB_SHOP_DATABASE",
        },
      },
    });
  });
});

describe("the screens of an analysis", () => {
  const facts = (screens: ReturnType<typeof screensOf>) =>
    screens.map(({ relation, ticked, fields, links }) => ({
      relation,
      ticked,
      fields,
      links,
    }));

  it("counts each screen's fields and links it both ways, through a table no screen shows (fails on links read one way only, or a field count of another table)", () => {
    expect(facts(screensOf(PROPOSAL))).toEqual([
      {
        relation: "orders",
        ticked: true,
        fields: 3,
        links: ["customers", "order_items"],
      },
      { relation: "customers", ticked: true, fields: 2, links: ["orders"] },
      { relation: "audit_log", ticked: false, fields: 1, links: [] },
    ]);
  });

  it("offers an existing connection's mapped tables first, then its analysis's, each once and every one ticked, without the tables a page leaves out (fails on a table listed twice, one left unticked, or a link table offered)", () => {
    const invoices = resource("invoices", true, "fact", "Invoices", [
      field("id"),
      field("order_id", "orders"),
    ]);
    const orders = resource("orders", true, "fact", "Orders", [field("id")]);

    expect(facts(connectionScreens([invoices, orders], PROPOSAL))).toEqual([
      { relation: "invoices", ticked: true, fields: 2, links: ["orders"] },
      {
        relation: "orders",
        ticked: true,
        fields: 1,
        links: ["customers", "invoices", "order_items"],
      },
      { relation: "customers", ticked: true, fields: 2, links: ["orders"] },
      { relation: "audit_log", ticked: true, fields: 1, links: [] },
    ]);
    expect(facts(connectionScreens([invoices], undefined))).toEqual([
      { relation: "invoices", ticked: true, fields: 2, links: ["orders"] },
    ]);
  });

  it("pre-checks public, or else the schema with the most tables (fails on a schema picked by order)", () => {
    const options = (...titles: string[]) =>
      titles.map((title) => ({ value: title.split(" ")[0], title }));
    const item = (values: string[]) => ({
      id: "s",
      kind: "schemas" as const,
      options: options(...values),
    });

    expect(preferredSchemas(item(["audit (9)", "public (1)"]))).toEqual([
      "public",
    ]);
    expect(preferredSchemas(item(["audit (2)", "sales (7)"]))).toEqual([
      "sales",
    ]);
    expect(preferredSchemas(item([]))).toEqual([]);
  });
});

describe("the next step of following a connection", () => {
  const NOTHING_ASKED = { analysis: false, schemas: false };
  const listed = { id: "shop" };
  const done = {
    id: "a",
    connection: "shop",
    status: "done" as const,
    progress: { relations: 3, described: 3 },
    proposal: PROPOSAL,
  };
  const answers = (extra: Partial<BuildAnswers> = {}): BuildAnswers => ({
    declared: true,
    listed,
    analysis: done,
    ...extra,
  });

  it("waits while the project is down, gives up after three minutes, and says a restart is due after twenty seconds without the connection (fails on a wait with no end, or a restart asked of a project that is only reloading)", () => {
    const down = answers({ declared: "unreachable" });
    const stale = answers({ listed: null });

    expect(nextStep(down, 0, NOTHING_ASKED)).toEqual({
      kind: "wait",
      progress: { kind: "reloading" },
    });
    expect(nextStep(down, RESTART_AFTER_MS, NOTHING_ASKED)).toEqual({
      kind: "wait",
      progress: { kind: "reloading" },
    });
    expect(nextStep(stale, RESTART_AFTER_MS, NOTHING_ASKED)).toEqual({
      kind: "wait",
      progress: { kind: "restart" },
    });
    expect(nextStep(down, RELOAD_LIMIT_MS, NOTHING_ASKED)).toEqual({
      kind: "failed",
      failure: { kind: "gave-up" },
    });
    expect(FOLLOW_LIMIT_MS).toBeGreaterThan(RELOAD_LIMIT_MS);
  });

  it("fails on a connection the project does not declare or lists with an error (fails on an analysis started over a connection that is not there)", () => {
    expect(nextStep(answers({ declared: false }), 0, NOTHING_ASKED)).toEqual({
      kind: "failed",
      failure: { kind: "undeclared" },
    });
    expect(
      nextStep(
        answers({ listed: { id: "shop", error: "ECONNRESET" } }),
        0,
        NOTHING_ASKED,
      ),
    ).toEqual({
      kind: "failed",
      failure: { kind: "connection", reason: "ECONNRESET" },
    });
  });

  it("starts the analysis when there is none, and ends with the proposal when it is done (fails on a second analysis started over a finished one)", () => {
    expect(nextStep(answers({ analysis: null }), 0, NOTHING_ASKED)).toEqual({
      kind: "analyse",
    });
    expect(nextStep(answers(), 0, NOTHING_ASKED)).toEqual({
      kind: "done",
      proposal: PROPOSAL,
    });
  });
});
