import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  AnalyseDatabase,
  GetAnalysis,
  MapResources,
} from "../../../implementations/dms-builder";
import {
  latestAnalysis,
  setCatalogConnectionsForTests,
  setModuleReloadForTests,
} from "../../../implementations/dms-builder/engine";
import { Column, Relation } from "./analysis-catalog";
import { projectDirectory } from "./helpers/project-files";
import {
  analysed,
  calls,
  catalogOver,
  damageKeptProfiles,
  finished,
  jobOf,
  LABELS,
  MEASURE_CONCURRENCY,
  MODULE,
  POLL_MS,
  profiled,
  RELATIONS,
  restartedAnalysis,
} from "./helpers/analysis-job";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { reloadedAtOnce } from "./reload-stub";
import { defined } from "../../helpers/defined";

const OP_TIMEOUT = 120_000;

let app: Fixture;

function proposesWhatIsMappable(): void {
  it("answers its job at once, then a proposal that writes nothing", async () => {
    const state = await analysed();
    expect(state.status).to.equal("done");
    expect(
      projectDirectory(app.root, path.join("modules", MODULE, "src")),
    ).to.deep.equal(["index.ts"]);
    expect(state.progress).to.include({ relations: 4, profiled: 3 });
    const proposal = defined(state.proposal);
    expect(
      proposal.resources.map((resource) => resource.relation),
    ).to.have.members(["erp.customers", "erp.orders", "erp.invoices"]);
    expect(proposal.excluded.map((entry) => entry.relation)).to.deep.equal([
      "erp.people",
    ]);
    const invoice = defined(
      proposal.resources.find(
        (resource) => resource.relation === "erp.invoices",
      ),
    );
    expect(
      invoice.fields.find((field) => field.column === "order_id")?.relation,
    ).to.include({ value: "erp.orders", rule: "F5" });
    expect(profiled()).to.deep.equal([
      "Profile:erp.customers",
      "Profile:erp.orders",
      "Profile:erp.invoices",
    ]);
    expect(calls.some((call) => call.includes("erp.people"))).to.equal(false);
  });

  it("reuses a finished analysis while the mapping, the schemas and the database are unchanged", async () => {
    const first = await analysed(["erp"]);
    expect(profiled()).to.have.length(3);
    calls.length = 0;
    const second = await analysed(["erp"]);
    expect(second.id).to.not.equal(first.id);
    expect(second.proposal).to.deep.equal(first.proposal);
    expect(second.progress).to.deep.equal(first.progress);
    expect(
      calls.filter(
        (call) =>
          call.startsWith("Profile:") || call.startsWith("CheckReference:"),
      ),
    ).to.deep.equal([]);
  });
}

function keepsItsMeasuresOnDisk(): void {
  it("reuses the measures after a restart", async () => {
    const first = await analysed(["erp", "restart"]);
    expect(profiled()).to.have.length(3);
    calls.length = 0;
    const restarted = await restartedAnalysis();
    const started = jobOf(
      restarted.startAnalysis({
        connection: "erp",
        module: MODULE,
        schemas: ["erp", "restart"],
      }),
    );
    let second = jobOf(restarted.analysisState(started.id));
    while (second.status === "running") {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      second = jobOf(restarted.analysisState(started.id));
    }
    expect(second.status).to.equal("done");
    expect(second.proposal).to.deep.equal(first.proposal);
    expect(
      calls.filter(
        (call) =>
          call.startsWith("Profile:") || call.startsWith("CheckReference:"),
      ),
    ).to.deep.equal([]);
  });
}

function distrustsADamagedFile(): void {
  it("measures again when a kept profile is damaged", async () => {
    await analysed(["erp", "damaged"]);
    damageKeptProfiles(app.root);
    calls.length = 0;
    const state = await analysed(["erp", "damaged"]);
    expect(state.status).to.equal("done");
    expect(profiled()).to.have.length(3);
  });
}

function keepsGoingWithoutADisk(): void {
  it("finishes an analysis whose measures cannot be kept", async () => {
    const folder = path.join(app.root, ".antelope");
    const aside = `${folder}.aside`;
    const existed = fs.existsSync(folder);
    if (existed) {
      fs.renameSync(folder, aside);
    }
    fs.writeFileSync(folder, "not a folder");
    try {
      const state = await analysed(["erp", "unwritable"]);
      expect(state.status).to.equal("done");
      expect(state.progress).to.include({ profiled: 3 });
    } finally {
      fs.rmSync(folder, { force: true });
      if (existed) {
        fs.renameSync(aside, folder);
      }
    }
  });
}

function boundsItsCatalogCalls(): void {
  it("profiles at most 4 relations at once", async () => {
    const wide = Array.from({ length: 10 }, (_, index) =>
      Relation({
        relation: `wide.t${index}`,
        key: ["id"],
        columns: [Column("id", "number")],
      }),
    );
    let inFlight = 0;
    let peak = 0;
    const base = catalogOver(wide);
    setCatalogConnectionsForTests({
      erp: {
        ...base,
        async DescribeRelations(names: string[]) {
          return names.map((name) =>
            defined(
              wide.find(
                (candidate) => `${candidate.schema}.${candidate.name}` === name,
              ),
            ),
          );
        },
        async Profile(request) {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 10));
          inFlight -= 1;
          return defined(base.Profile)(request);
        },
      },
    });
    try {
      const state = await analysed(["wide"]);
      expect(state.status).to.equal("done");
      expect(state.progress).to.include({ toProfile: 10, profiled: 10 });
      expect(peak).to.equal(MEASURE_CONCURRENCY);
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
  });
}

function measuresAgainWhatFailed(): void {
  it("profiles again the relation whose measures failed, and checks again the reference that did, but keeps a measure the database answered empty", async () => {
    const failing = catalogOver(RELATIONS);
    const failure = { status: "error", code: "ReqlDriverError" } as const;
    setCatalogConnectionsForTests({
      erp: {
        ...failing,
        async Profile(request) {
          const profile = await defined(failing.Profile)(request);
          if (request.relation === "erp.invoices") {
            return { ...profile, rows: failure };
          }
          return request.relation === "erp.orders"
            ? { ...profile, rows: { status: "error", code: "empty" } }
            : profile;
        },
        CheckReference: async () => failure,
      },
    });
    try {
      await analysed(["erp", "failures"]);
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
    calls.length = 0;
    await analysed(["erp", "failures"]);
    expect(profiled()).to.deep.equal(["Profile:erp.invoices"]);
    expect(calls).to.include("CheckReference:erp.invoices.order_id");
  });
}

function answersLaterAnalyses(): void {
  it("profiles again only the relation whose measures timed out", async () => {
    const slow = catalogOver(RELATIONS);
    setCatalogConnectionsForTests({
      erp: {
        ...slow,
        async Profile(request) {
          const profile = await defined(slow.Profile)(request);
          return request.relation === "erp.invoices"
            ? { ...profile, rows: { status: "timeout" } }
            : profile;
        },
      },
    });
    try {
      expect((await analysed(["erp", "timeouts"])).progress.timeouts).to.equal(
        1,
      );
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
    calls.length = 0;
    const next = await analysed(["erp", "timeouts"]);
    expect(profiled()).to.deep.equal(["Profile:erp.invoices"]);
    expect(next.progress).to.include({ profiled: 3, timeouts: 0 });
  });

  it("counts a reference check that timed out (fails when only the measures of a profile count)", async () => {
    setCatalogConnectionsForTests({
      erp: {
        ...catalogOver(RELATIONS),
        CheckReference: async () => ({ status: "timeout" }),
      },
    });
    try {
      calls.length = 0;
      const { progress } = await analysed(["erp", "slow-references"]);
      expect(progress.timeouts).to.equal(1);
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
  });

  it("profiles again once the database's catalog changed", async () => {
    await analysed(["erp"]);
    calls.length = 0;
    const grown = RELATIONS.map((relation) =>
      relation.name === "invoices"
        ? { ...relation, estimatedRows: 1000 }
        : relation,
    );
    setCatalogConnectionsForTests({ erp: catalogOver(grown) });
    try {
      await analysed(["erp"]);
      expect(profiled()).to.have.length(3);
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
  });

  it("leaves out what the module mapped or excluded, and points references at what it mapped", async () => {
    await analysed();
    const mapped = await MapResources({
      module: MODULE,
      connection: "erp",
      resources: [
        {
          relation: "erp.orders",
          label: "reference",
          tableView: true,
          writable: false,
          fields: [{ column: "reference" }],
        },
      ],
      excluded: [{ relation: "erp.customers", reason: "not needed" }],
    });
    expectOk(mapped, "MapResources");
    calls.length = 0;
    const proposal = defined((await analysed()).proposal);
    expect(
      proposal.resources.map((resource) => resource.relation),
    ).to.deep.equal(["erp.invoices"]);
    expect(calls).to.not.include("Profile:erp.orders");
    const invoice = proposal.resources[0];
    expect(
      invoice.fields.find((field) => field.column === "order_id")?.relation
        ?.value,
    ).to.equal("erp.orders");
  });

  it("refuses a connection the builder does not declare, and the project's own module", async () => {
    const unknown = await AnalyseDatabase({
      connection: "crm",
      module: MODULE,
    });
    expect(JSON.stringify(unknown)).to.include("importOverrides");
    const own = await AnalyseDatabase({ connection: "erp", module: "nope" });
    expect(own.ok).to.equal(false);
  });
}

function pointsAcrossSchemas(): void {
  it("points a column of the schema asked for at a table mapped in another, and counts only that schema's tables as mapped", async () => {
    const lines = Relation({
      relation: "sales.lines",
      key: ["id"],
      columns: [
        Column("id", "string"),
        Column("name", "string"),
        Column("order_id", "string"),
      ],
    });
    const relations = [...RELATIONS, lines];
    const catalog = catalogOver(relations);
    setCatalogConnectionsForTests({
      erp: {
        ...catalog,
        ListRelations: async (schemas) =>
          relations.filter(({ schema }) => schemas?.includes(schema) ?? true),
        DescribeRelations: async (names) =>
          relations.filter(({ schema, name }) =>
            names.includes(`${schema}.${name}`),
          ),
      },
    });
    try {
      const { mapped, resources } = defined(
        (await analysed(["sales"])).proposal,
      );
      expect(resources.map(({ relation }) => relation)).to.deep.equal([
        "sales.lines",
      ]);
      expect(
        resources[0].fields.find(({ column }) => column === "order_id")
          ?.relation?.value,
      ).to.equal("erp.orders");
      expect(mapped).to.deep.equal([]);
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
  });
}

function tellsMappedFromUnreadable(): void {
  it("names every relation the module maps once nothing is left to propose", async () => {
    const mapped = await MapResources({
      module: MODULE,
      connection: "erp",
      resources: [...LABELS].map(([relation, label]) => ({
        relation,
        label,
        tableView: true,
        writable: false,
        fields: [{ column: label }],
      })),
    });
    expectOk(mapped, "MapResources");
    const proposal = defined((await analysed()).proposal);
    expect(proposal.resources).to.deep.equal([]);
    expect(proposal.open).to.deep.equal([]);
    expect(proposal.mapped).to.deep.equal([
      "erp.customers",
      "erp.invoices",
      "erp.orders",
    ]);
  });

  it("names no mapped relation when the account reads no table", async () => {
    setCatalogConnectionsForTests({ erp: catalogOver([]) });
    try {
      const proposal = defined((await analysed()).proposal);
      expect(proposal.resources).to.deep.equal([]);
      expect(proposal.mapped).to.deep.equal([]);
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
  });
}

function keepsOneJobPerConnection(): void {
  it("answers a connection's latest job: the running one on a second start, then the next once it finished", async () => {
    const first = jobOf(
      await AnalyseDatabase({ connection: "erp", module: MODULE }),
    );
    const again = jobOf(
      await AnalyseDatabase({ connection: "erp", module: MODULE }),
    );
    expect(again.id).to.equal(first.id);
    expect(jobOf(latestAnalysis("erp")).id).to.equal(first.id);
    await finished(first);
    expect(jobOf(latestAnalysis("erp"))).to.include({
      id: first.id,
      status: "done",
    });
    const next = jobOf(
      await AnalyseDatabase({ connection: "erp", module: MODULE }),
    );
    expect(next.id).to.not.equal(first.id);
    expect(jobOf(latestAnalysis("erp")).id).to.equal(next.id);
    expect((await GetAnalysis(first.id)).ok).to.equal(false);
    await finished(next);
  });

  it("answers no job for a connection never analysed", () => {
    expect(latestAnalysis("crm").ok).to.equal(false);
  });

  it("asks which schemas matter before profiling a large database", async () => {
    const many = Array.from({ length: 201 }, (_, index) =>
      Relation({
        relation: `big.t${index}`,
        key: ["id"],
        columns: [Column("id", "number")],
      }),
    );
    setCatalogConnectionsForTests({ erp: catalogOver(many) });
    try {
      const proposal = defined((await analysed()).proposal);
      expect(proposal.open.map((item) => item.kind)).to.deep.equal(["schemas"]);
      expect(calls.some((call) => call.startsWith("Profile:"))).to.equal(false);
    } finally {
      setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    }
  });
}

describe("an analysis job", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    calls.length = 0;
  });

  before(() => {
    app = createFixture({ modules: [MODULE] });
    setCatalogConnectionsForTests({ erp: catalogOver(RELATIONS) });
    setModuleReloadForTests(reloadedAtOnce);
  });

  after(() => {
    setCatalogConnectionsForTests();
    setModuleReloadForTests();
    destroyFixture();
  });

  proposesWhatIsMappable();
  boundsItsCatalogCalls();
  keepsItsMeasuresOnDisk();
  distrustsADamagedFile();
  keepsGoingWithoutADisk();
  measuresAgainWhatFailed();
  answersLaterAnalyses();
  pointsAcrossSchemas();
  tellsMappedFromUnreadable();
  keepsOneJobPerConnection();
});
