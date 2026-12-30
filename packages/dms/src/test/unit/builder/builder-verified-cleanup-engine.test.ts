import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { Project, SyntaxKind } from "ts-morph";
import {
  AddQuery,
  ComposePage,
  ConfigureProject,
  CreateCategory,
  CreatePage,
  CreateResource,
  DeleteResource,
  GetPageStructure,
} from "../../../implementations/dms-builder";
import {
  databasePins,
  databasePriority,
  nativeKind,
  ownModuleId,
  projectModules,
  proposeMapping,
} from "../../../implementations/dms-builder/engine";
import { Column, Input, Profiled, Relation } from "./analysis-catalog";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { projectFile } from "./helpers/project-files";

function objectLiteral(code: string) {
  const project = new Project({ useInMemoryFileSystem: true });
  const file = project.createSourceFile("sample.ts", `const x = ${code};`);
  return file.getFirstDescendantByKindOrThrow(
    SyntaxKind.ObjectLiteralExpression,
  );
}

describe("[unit] builder verified cleanup: nativeKind and mixed types (s02-r11)", () => {
  it("groups document and SQL native kinds consistently and reports mixed-type declarations", () => {
    const textKey = nativeKind("objectId 100%");
    expect(nativeKind("uuid 100%")).to.equal(textKey);
    expect(nativeKind("string 100%")).to.equal(textKey);
    expect(nativeKind("STRING 100%")).to.equal(textKey);

    const numKey = nativeKind("int 100%");
    expect(nativeKind("long 100%")).to.equal(numKey);
    expect(nativeKind("double 100%")).to.equal(numKey);
    expect(nativeKind("decimal 100%")).to.equal(numKey);
    expect(nativeKind("NUMBER 100%")).to.equal(numKey);
    expect(numKey).to.not.equal(textKey);

    expect(nativeKind("varchar(255)")).to.equal(nativeKind("text"));
    expect(nativeKind("int(11) unsigned")).to.equal(
      nativeKind("decimal(10, 2)"),
    );
    expect(nativeKind("date 100%")).to.not.equal(textKey);
    expect(nativeKind("bool 100%")).to.not.equal(numKey);

    const proposal = proposeMapping(
      Input(
        [
          Relation({
            relation: "erp.events",
            key: ["_id"],
            columns: [
              Column("_id", "string", { nullable: false, hasDefault: true }),
              Column("name", "string"),
              Column("customer", "string", {
                native: "string 50% | int 30% | date 20%",
                accepts: [],
                unsupported: "mixed",
              }),
            ],
          }),
        ],
        [
          Profiled("erp.events", 500, {
            name: { traits: ["label-candidate"], avgLength: 10 },
          }),
        ],
      ),
    );
    const question = proposal.open.find(
      (entry) => entry.id === "field-type:erp.events.customer",
    );
    expect(question?.options.map((option) => option.value)).to.deep.equal([
      "string",
      "number",
      "date",
      null,
    ]);
  });
});

describe("[unit] builder verified cleanup: propertyNamed value callers (s02-r55)", function () {
  this.timeout(90_000);

  it("reads databasePriority including duplicate keys and computes databasePins and projectModules", () => {
    const entry = objectLiteral(
      `{ exportPriority: { "@antelopejs/interface-database": 1, "@antelopejs/interface-database": -5 } }`,
    );
    expect(databasePriority(entry)).to.equal(-5);
    expect(databasePriority(objectLiteral(`{}`))).to.equal(0);
    expect(
      databasePriority(
        objectLiteral(
          `{ exportPriority: { "@antelopejs/interface-database": computed() } }`,
        ),
      ),
    ).to.equal(undefined);

    const app = createFixture({ modules: ["billing"] });
    try {
      const configPath = path.join(app.root, "antelope.config.ts");
      fs.writeFileSync(
        configPath,
        [
          'import { defineConfig } from "@antelopejs/interface-core/config";',
          "export default defineConfig({",
          '  name: "fixture",',
          "  modules: {",
          '    app: { source: { type: "local", path: "." } },',
          '    billing: { source: { type: "local", path: "modules/billing" } },',
          `    ${JSON.stringify(ownModuleId())}: { source: { type: "local", path: "." } },`,
          '    dbA: { exportPriority: { "@antelopejs/interface-database": 1 } },',
          '    dbB: { exportPriority: { "@antelopejs/interface-database": 5 } },',
          '    pinned: { importOverrides: { "@antelopejs/interface-database": "dbB" } },',
          "  },",
          "});",
          "",
        ].join("\n"),
      );
      const nextStamp = Date.now() / 1000 + 10;
      fs.utimesSync(configPath, nextStamp, nextStamp);
      expect(projectModules().map((m) => m.id)).to.include("billing");

      const connection = (provider: string) => ({
        provider,
        path: "",
        selected: true,
      });
      const result = databasePins((moduleId) => {
        if (moduleId === ownModuleId()) {
          return [connection("dbA"), connection("dbB")];
        }
        if (moduleId === "billing" || moduleId === "pinned") {
          return [connection("dbB")];
        }
        return [];
      });
      expect(result.ownDatabase).to.equal("dbB");
      expect(result.pins).to.deep.equal([
        { module: "billing", provider: "dbB" },
        { module: ownModuleId(), provider: "dbB" },
      ]);
    } finally {
      destroyFixture();
    }
  });
});

describe("[unit] builder verified cleanup: property key formatting (s02-r42)", function () {
  this.timeout(90_000);

  it("formats bare and quoted keys in ConfigureProject and CreateResource", async () => {
    const app = createFixture({ modules: ["extra"] });
    try {
      expectOk(
        await ConfigureProject([
          {
            op: "AddModule",
            id: "plainMod",
            entry: {
              source: {
                type: "package",
                package: "@antelopejs/example",
                version: "^1.0.0",
              },
              config: {
                nested: {
                  plain: 1,
                  "my-key": true,
                },
              },
            },
          },
          {
            op: "AddModule",
            id: "@scope/pkg",
            entry: {
              source: {
                type: "package",
                package: "@scope/pkg",
                version: "^1.0.0",
              },
            },
          },
        ]),
        "ConfigureProject",
      );
      const configText = projectFile(app.root, "antelope.config.ts");
      expect(configText).to.include("plainMod: {");
      expect(configText).to.include('"@scope/pkg": {');
      expect(configText).to.include('"my-key": true,');

      expectOk(
        await CreateResource({
          name: "ledger",
          fields: [
            {
              name: "orderTotal",
              dataType: { $dataType: "number" },
              columnExtras: { defaultValue: 0 },
            },
          ],
        }),
        "CreateResource ledger",
      );
      const dbText = app.read("ledger/database.ts");
      const apiText = app.read("ledger/data-api.ts");
      expect(dbText).to.include("declare orderTotal: number;");
      expect(apiText).to.include("declare orderTotal: number;");
      expect(apiText).to.include("defaultValue: 0");
    } finally {
      destroyFixture();
    }
  });
});

describe("[unit] builder verified cleanup: deleteResource empty dir (s02-r37)", function () {
  this.timeout(90_000);
  let app: Fixture;

  before(() => {
    app = createFixture();
  });

  after(() => {
    destroyFixture();
  });

  it("removes an empty resource directory on delete and keeps a non-empty one", async () => {
    expectOk(
      await CreateResource({
        name: "invoice",
        fields: [{ name: "amount", dataType: { $dataType: "number" } }],
      }),
      "CreateResource invoice",
    );
    const invoiceDir = path.join(app.root, "src", "invoice");
    expect(fs.existsSync(invoiceDir)).to.equal(true);
    expectOk(
      await DeleteResource("invoice", { keepData: true }),
      "DeleteResource invoice",
    );
    expect(fs.existsSync(invoiceDir)).to.equal(false);

    expectOk(
      await CreateResource({
        name: "receipt",
        fields: [{ name: "amount", dataType: { $dataType: "number" } }],
      }),
      "CreateResource receipt",
    );
    const receiptDir = path.join(app.root, "src", "receipt");
    const extraFile = path.join(receiptDir, "notes.txt");
    fs.writeFileSync(extraFile, "keep me\n");
    expectOk(
      await DeleteResource("receipt", { keepData: true }),
      "DeleteResource receipt",
    );
    expect(fs.existsSync(receiptDir)).to.equal(true);
    expect(fs.existsSync(extraFile)).to.equal(true);
  });
});

describe("[unit] builder verified cleanup: addQuery and stageQuery precedence (s04-r15)", function () {
  this.timeout(90_000);
  let app: Fixture;

  before(() => {
    app = createFixture();
  });

  after(() => {
    destroyFixture();
  });

  it("enforces stale before not_found in AddQuery and rejects missing resource in ComposePage", async () => {
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreatePage({
        name: "stats",
        displayName: "Stats",
        category: "pages.shop",
      }),
      "CreatePage",
    );
    expectOk(
      await CreateResource({
        name: "order",
        fields: [{ name: "amount", dataType: { $dataType: "number" } }],
      }),
      "CreateResource order",
    );

    const beforeText = app.read("stats/page.ts");
    const pageStructure = expectOk(
      await GetPageStructure("/shop/stats"),
      "GetPageStructure",
    );

    const missing = await AddQuery(
      "/shop/stats",
      {
        name: "orderCount",
        resource: "missing_resource",
        template: "count",
        params: {},
      },
      { expectedVersion: pageStructure.version },
    );
    expect(missing.ok).to.equal(false);
    if (!missing.ok) {
      expect(missing.error.code).to.equal("not_found");
    }
    expect(app.read("stats/page.ts")).to.equal(beforeText);

    const staleValid = await AddQuery(
      "/shop/stats",
      {
        name: "orderCount",
        resource: "order",
        template: "count",
        params: {},
      },
      { expectedVersion: "outdated-version" },
    );
    expect(staleValid.ok).to.equal(false);
    if (!staleValid.ok) {
      expect(staleValid.error.code).to.equal("stale");
    }

    const staleMissing = await AddQuery(
      "/shop/stats",
      {
        name: "orderCount",
        resource: "missing_resource",
        template: "count",
        params: {},
      },
      { expectedVersion: "outdated-version" },
    );
    expect(staleMissing.ok).to.equal(false);
    if (!staleMissing.ok) {
      expect(staleMissing.error.code).to.equal("stale");
    }

    const composed = await ComposePage({
      page: "/shop/stats",
      blocks: [
        {
          name: "kpi",
          type: "KpiCard",
          config: { title: "Orders" },
          query: {
            resource: "missing_resource",
            template: "count",
            params: {},
            response: "value",
          },
        },
      ],
    });
    expect(composed.ok).to.equal(false);
    if (!composed.ok && composed.error.code === "invalid_config") {
      expect(
        composed.error.issues.some((issue) =>
          issue.message.includes("missing_resource"),
        ),
      ).to.equal(true);
    } else {
      throw new Error(
        `Expected invalid_config, got ${JSON.stringify(composed)}`,
      );
    }
  });
});
