import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  CreateResource,
  GetResourceStructure,
  ListCategories,
  ListPages,
  ListResources,
} from "../../../implementations/dms-builder";
import {
  configureProjectWithVariables,
  connectionWiring,
} from "../../../implementations/dms-builder/engine";
import {
  createFixture,
  destroyFixture,
  expectOk,
  snapshotFixture,
  type Fixture,
} from "./harness";
import {
  type OptionForm,
  type OptionKind,
  type OptionSource,
  writeOption,
} from "./helpers/option-spellings";
import { gitInit } from "./helpers/processes";
import { projectFile } from "./helpers/project-files";

const OP_TIMEOUT = 120_000;
const DATABASE = "@antelopejs/interface-database";
const CATALOG = "@antelopejs/interface-database-catalog";
const RESOURCE_FILE = "order/data-api.ts";

/**
 * The spellings every report reads: a constant of the file, an enum member of
 * the file and a template over constants. An imported constant and a shorthand
 * are left out: the project-config lookups answer conservatively on an imported
 * source, and a shorthand in a resource column is opaque by design.
 */
const FORMS: OptionForm[] = ["constant", "enum", "template"];

/** A kind that cannot be written in a form (a boolean enum, a template over a number) is written as a constant. */
function formFor(kind: OptionKind, form: OptionForm): OptionForm {
  const needsText =
    form === "enum" || form === "importedEnum" || form === "template";
  const fits = kind === "string" || (kind === "number" && form !== "template");
  return needsText && !fits ? "constant" : form;
}

/**
 * Writes the options of one file in one form: each call returns the text that
 * replaces the literal in the source, and `finish` the statements the file
 * needs above its code, with the module the imports read.
 */
class Spelling {
  private readonly source: OptionSource;
  private count = 0;

  constructor(
    private readonly form: OptionForm,
    module: string,
    prefix: string,
  ) {
    this.source = {
      module,
      prefix,
      imports: [],
      declarations: [],
      values: [],
      entries: [],
    };
  }

  /** The `key: value` entry, or the key alone in the shorthand form. */
  entry(
    key: string,
    kind: OptionKind,
    value: string | number | boolean,
  ): string {
    writeOption(
      {
        key,
        kind,
        value,
        form: formFor(kind, this.form),
        split: this.count,
      },
      this.count,
      this.source,
    );
    this.count += 1;
    return this.source.entries[this.source.entries.length - 1];
  }

  /** The text that stands for the value alone, where no key names it. */
  value(
    key: string,
    kind: OptionKind,
    value: string | number | boolean,
  ): string {
    const entry = this.entry(key, kind, value);
    return entry.startsWith(`${key}: `) ? entry.slice(key.length + 2) : entry;
  }

  /** `text` under the imports and constants its entries need. */
  finish(text: string): string {
    const head = [...new Set(this.source.imports), ...this.source.declarations];
    return head.length === 0 ? text : `${head.join("\n")}\n\n${text}`;
  }

  /** The module the imports read, or nothing when the form imports none. */
  values(): string | undefined {
    return this.source.values.length === 0
      ? undefined
      : `${this.source.values.join("\n")}\n`;
  }
}

/** Writes a file under `src` and the values module its spelling imports from. */
function writeSpelled(
  app: Fixture,
  file: string,
  text: (spelling: Spelling) => string,
  form: OptionForm,
): void {
  const spelling = new Spelling(form, "./values", "v");
  const body = text(spelling);
  app.write(file, spelling.finish(body));
  const values = spelling.values();
  if (values) {
    app.write(file.replace(/[^/]+$/, "values.ts"), values);
  }
}

const CATEGORY_HEAD = `import { Placeholder } from "@antelopejs/interface-dms/base";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import {
  Category,
  PageController,
  RegisterModule,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
`;

/** The module, the category and the page: ids, type, module, slugs and the titles the scan reads. */
function boardSource(spelling: Spelling): string {
  return `${CATEGORY_HEAD}
RegisterModule({
  ${spelling.entry("id", "string", "shop")},
  ${spelling.entry("title", "string", "Shop")},
  defaultCategory: { ${spelling.entry("urlSlug", "string", "store")} },
});

export const boardCategory = Category(${spelling.value("id", "string", "board")}, {
  ${spelling.entry("displayName", "string", "Board")},
  ${spelling.entry("type", "string", "label")},
  ${spelling.entry("order", "number", 4)},
  ${spelling.entry("hidden", "boolean", true)},
});

@RegisterPage()
export class ShopPage extends PageController(
  ${spelling.value("id", "string", "front")},
  {
    ${spelling.entry("displayName", "string", "Front")},
    ${spelling.entry("module", "string", "shop")},
    ${spelling.entry("urlSlug", "string", "main")},
    ${spelling.entry("order", "number", 2)},
    ${spelling.entry("hidden", "boolean", false)},
  },
  DefaultLayout({ fullWidth: true }),
) {
  static placeholder = Placeholder({ label: "Front" });
}
`;
}

/** What each report-only reader answers: the whole value of every one, so a field no assertion names still counts. */
interface Reports {
  categories: Awaited<ReturnType<typeof ListCategories>>;
  pages: Awaited<ReturnType<typeof ListPages>>;
  resource: ReturnType<typeof structureOf>;
  resources: Awaited<ReturnType<typeof ListResources>>;
  wiring: ReturnType<typeof connectionWiring>;
}

type Structure = Awaited<ReturnType<typeof GetResourceStructure>>;

/** The structure without `version`, which hashes the file's text and so changes with any spelling. */
function structureOf(result: Structure) {
  const { version: _version, ...structure } = expectOk(
    result,
    "GetResourceStructure",
  );
  return structure;
}

async function reportsOf(): Promise<Reports> {
  return {
    categories: await ListCategories(),
    pages: await ListPages(),
    resource: structureOf(await GetResourceStructure("order")),
    resources: await ListResources(),
    wiring: connectionWiring("erp"),
  };
}

/** The resource file as `CreateResource` wrote it, each option the report reads in the form given. */
function respell(source: string, spelling: Spelling): string {
  const swaps: [string, string][] = [
    ['name: "Status"', spelling.entry("name", "string", "Status")],
    ["order: 3", spelling.entry("order", "number", 3)],
    ["filterable: true", spelling.entry("filterable", "boolean", true)],
  ];
  const route = /Controller\(\s*"([^"]+)"/.exec(source)?.[1];
  expect(route, source).to.not.equal(undefined);
  const swapped = swaps.reduce((text, [from, to]) => {
    expect(text, `${from} in the resource file`).to.contain(from);
    return text.replace(from, to);
  }, source);
  return swapped.replace(
    `"${route}"`,
    spelling.value("route", "string", route ?? ""),
  );
}

/** The project's config, with the overrides and the module entry the ownership lookups read, in the form given. */
function respellConfig(config: string, spelling: Spelling): string {
  const override = `{ interface: ${spelling.value("interface", "string", DATABASE)}, source: ${spelling.value("source", "string", "elsewhere-driver")}, id: ${spelling.value("id", "string", "elsewhere")} }`;
  return spelling.finish(
    config.replace(
      /modules: \{/,
      `modules: {\n    other: { importOverrides: [${override}] },\n    "legacy-api": ${spelling.value("entry", "string", "^1.5.0")},`,
    ),
  );
}

let app: Fixture;

describe("[formal] the report-only readers of the builder engine answer the same whatever way an option is written", () => {
  let literalReports: Reports;
  let config = "";
  let resourceSource = "";

  before(async function () {
    this.timeout(OP_TIMEOUT);
    app = createFixture({ modules: ["dms-builder", "dms-assistant"] });
    gitInit(app.root);
    fs.writeFileSync(path.join(app.root, ".gitignore"), ".env\n");
    const catalog = {
      importOverrides: [
        { interface: CATALOG, source: "builder-db-erp", id: "erp" },
      ],
    };
    expectOk(
      configureProjectWithVariables(
        [
          {
            op: "AddModule",
            id: "builder-db-erp",
            entry: {
              source: {
                type: "package",
                package: "@antelopejs/postgres",
                version: "^0.2.1",
              },
              config: { mode: "external" },
              env: { url: "BUILDER_DB_ERP_URL" },
              exportPriority: { [DATABASE]: -1 },
            },
          },
          { op: "ConfigureModule", id: "dms-builder", entry: catalog },
          { op: "ConfigureModule", id: "dms-assistant", entry: catalog },
        ],
        [
          {
            name: "BUILDER_DB_ERP_URL",
            value: "postgres://reader:pw@db.example:5432/erp",
          },
        ],
      ),
      "connecting erp",
    );
    expectOk(
      await CreateResource({
        name: "order",
        displayName: "Order",
        fields: [
          {
            name: "status",
            label: "Status",
            dataType: { $dataType: "string" },
            order: 3,
            filterable: true,
          },
        ],
      }),
      "CreateResource",
    );
    fs.mkdirSync(path.join(app.root, "src", "board"));
    app.write("index.ts", 'import "./board/category";\n\nexport {};\n');
    config = projectFile(app.root, "antelope.config.ts");
    resourceSource = app.read(RESOURCE_FILE);
    snapshotFixture();
  });

  after(() => destroyFixture());

  function spell(form: OptionForm): void {
    app = createFixture({ fromSnapshot: true });
    writeSpelled(app, "board/category.ts", boardSource, form);
    writeSpelled(
      app,
      RESOURCE_FILE,
      (spelling) => respell(resourceSource, spelling),
      form,
    );
    const spelling = new Spelling(form, "./src/values", "v");
    fs.writeFileSync(
      path.join(app.root, "antelope.config.ts"),
      respellConfig(config, spelling),
    );
    const values = spelling.values();
    if (values) {
      fs.writeFileSync(path.join(app.root, "src", "values.ts"), values);
    }
  }

  it("reads the literal spelling as the values it holds", async function () {
    this.timeout(OP_TIMEOUT);
    spell("literal");
    literalReports = await reportsOf();
    expect(literalReports.pages.map((page) => page.ref)).to.include(
      "/modules/shop/store/main",
    );
    expect(
      literalReports.categories.find((entry) => entry.ref === "board"),
    ).to.include({
      section: true,
    });
    expect(literalReports.wiring).to.deep.include({
      driver: "builder-db-erp",
      ownsDriver: true,
    });
    const status = literalReports.resource.fields.find(
      (field) => field.name === "status",
    );
    expect(status).to.include({ label: "Status", filterable: true });
  });

  for (const form of FORMS) {
    it(`answers the same when every option is written as ${form}`, async function () {
      this.timeout(OP_TIMEOUT);
      spell(form);
      expect(await reportsOf()).to.deep.equal(literalReports);
    });
  }
});
