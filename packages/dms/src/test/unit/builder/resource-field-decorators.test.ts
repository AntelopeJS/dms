import { expect } from "chai";
import {
  ConfigureField,
  CreateResource,
  GetResourceStructure,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 60_000;
const DATA_API_FILE = "badge/data-api.ts";
const DATABASE_FILE = "badge/database.ts";
const READ_WRITE = "@Access(AccessMode.ReadWrite)";

let app: Fixture;

/** A source's code on one line. */
function code(file: string): string {
  return app.read(file).replaceAll(/\s+/g, " ");
}

/** Replaces the last `from` of a source, the one on `pin`: `_id` comes first. */
function rewrite(file: string, from: string, to: string): void {
  const source = app.read(file);
  const at = source.lastIndexOf(from);
  expect(at, `${from} in ${file}`).to.be.greaterThan(-1);
  app.write(file, source.slice(0, at) + to + source.slice(at + from.length));
}

async function configure(
  patch: Parameters<typeof ConfigureField>[1],
): Promise<void> {
  expectOk(await ConfigureField("badge#pin", patch), "ConfigureField");
}

describe("a field whose decorators hold what the builder does not model: rewritten from the aspects alone, a write-only field answers its value to everyone who may list the rows", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async function () {
    this.timeout(120_000);
    app = createFixture({ compilerOptions: { noUnusedLocals: true } });
    expectOk(
      await CreateResource({
        name: "badge",
        fields: [
          {
            name: "pin",
            dataType: { $dataType: "string" },
            sortable: true,
            searchable: true,
            indexed: true,
          },
        ],
      }),
      "CreateResource",
    );
  });

  afterEach(() => destroyFixture());

  for (const access of [
    "@Access(AccessMode.WriteOnly)",
    "@Access(AccessMode.ReadWrite, { edit: AccessMode.ReadOnly })",
  ]) {
    it(`keeps ${access} when a patch changes the label`, async () => {
      rewrite(DATA_API_FILE, READ_WRITE, access);
      await configure({ label: "Pin" });
      expect(code(DATA_API_FILE)).to.contain('name: "Pin"');
      expect(code(DATA_API_FILE)).to.contain(access);
      expect(code(DATA_API_FILE)).to.not.contain(READ_WRITE);
    });
  }

  for (const access of ["@Access(AccessMode.WriteOnly)", ""]) {
    it(`keeps ${access || "a field without @Access"} when a patch sends back the access its structure holds (fails when an access the builder does not write reads as readwrite)`, async () => {
      rewrite(DATA_API_FILE, READ_WRITE, access);
      const structure = expectOk(
        await GetResourceStructure("badge"),
        "GetResourceStructure",
      );
      const pin = structure.fields.find((field) => field.name === "pin");
      expect(pin?.label).to.equal("pin");
      expect(pin?.access).to.equal(undefined);
      await configure({ label: "Pin", access: pin?.access });
      expect(code(DATA_API_FILE)).to.contain('name: "Pin"');
      expect(code(DATA_API_FILE)).to.contain(access);
      expect(code(DATA_API_FILE)).to.not.contain(READ_WRITE);
    });
  }

  it("gives no access to a field its author left without one", async () => {
    rewrite(DATA_API_FILE, READ_WRITE, "");
    await configure({ label: "Pin" });
    expect(code(DATA_API_FILE)).to.contain('name: "Pin"');
    expect(code(DATA_API_FILE)).to.not.contain(READ_WRITE);
  });

  it("writes the access a patch sends in place of the author's", async () => {
    rewrite(DATA_API_FILE, READ_WRITE, "@Access(AccessMode.WriteOnly)");
    await configure({ access: "readwrite" });
    expect(code(DATA_API_FILE)).to.contain(READ_WRITE);
    expect(code(DATA_API_FILE)).to.not.contain("WriteOnly");
  });

  it("keeps the arguments of the decorators a patch does not turn off", async () => {
    rewrite(DATA_API_FILE, "@Sortable()", "@Sortable({ noIndex: true })");
    rewrite(DATA_API_FILE, "@Searchable()", '@Searchable("equals")');
    await configure({ label: "Pin", sortable: true });
    expect(code(DATA_API_FILE)).to.contain("@Sortable({ noIndex: true })");
    expect(code(DATA_API_FILE)).to.contain('@Searchable("equals")');

    await configure({ sortable: false });
    expect(code(DATA_API_FILE)).to.not.contain("@Sortable(");
    expect(code(DATA_API_FILE)).to.contain('@Searchable("equals")');
  });

  it("keeps a column hidden from AI, and its unique index, when the index or the type is patched", async () => {
    rewrite(DATABASE_FILE, "@Index()", "@Index({ unique: true })");
    rewrite(
      DATABASE_FILE,
      '@Field("string")',
      '@Field("string", { hiddenFromAi: true })',
    );
    await configure({ indexed: true });
    expect(code(DATABASE_FILE)).to.contain("@Index({ unique: true })");
    expect(code(DATABASE_FILE)).to.contain(
      '@Field("string", { hiddenFromAi: true })',
    );

    await configure({ dataType: { $dataType: "number" } });
    expect(code(DATABASE_FILE)).to.contain(
      '@Field("number", { hiddenFromAi: true })',
    );
  });
});
