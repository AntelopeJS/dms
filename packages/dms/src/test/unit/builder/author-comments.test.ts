import { expect } from "chai";
import type {
  BlockDraft,
  BlockNode,
  ConfigObject,
} from "@antelopejs/interface-dms-builder";
import {
  ConfigureBlock,
  ConfigureField,
  CreateCategory,
  CreatePage,
  CreateResource,
  GetPageStructure,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const DATABASE_FILE = "ledger/database.ts";
const DATA_API_FILE = "ledger/data-api.ts";
const OP_TIMEOUT = 60_000;

const ROW = `  /** What moved this week. */
  static row = /* side by side */ HStack({
    // breathing room
    spacing: "4px", // tight
    wrap: true,
  })
    // what came in
    .child("orders", KpiCard({
      title: "Orders", // the short name
      /* newest last */
      staticSparkline: [
        1, // monday
        2, // tuesday
        3,
      ] satisfies number[],
    }), { colSpan: 2 }) // two wide
    // what went out
    .child("sales", KpiCard({ title: "Sales" /* gross */ })); // both in euros
`;

const DOC = `/**
   * What the entry is about.
   * One line at most.
   */
  // shown first
  `;
const COLUMN = `${DOC}@Field("string") declare memo: string;`;
const FIELD = `${DOC}@Listable() // in the grid
  @Column({
    // as printed
    name: "Memo",
    type: new DefaultDataTypes.StringType(),
  })
  /* may be empty */
  @Optional()
  @Access(AccessMode.ReadWrite)
  /** Free text. */
  declare memo: string;`;

/** Functions of the page's author that take a type argument. */
const HELPERS = `function pick<Name extends string = string>(name: string): string {
  return name;
}

function text(name: string) {
  return { as: <Name extends string>() => name };
}`;

interface Save {
  name: string;
  edit: (row: BlockDraft) => void;
  changes: [from: string, to: string][];
}

function childOf(row: BlockDraft, name: string): BlockDraft {
  const child = row.children?.find((entry) => entry.name === name);
  if (!child) throw new Error(`no child "${name}"`);
  return child;
}

function configOf(block: BlockDraft): ConfigObject {
  block.config ??= {};
  return block.config;
}

const SAVES: Save[] = [
  {
    name: "an option of the container changes",
    edit: (row) => {
      configOf(row).spacing = "8px";
    },
    changes: [[`spacing: "4px"`, `spacing: "8px"`]],
  },
  {
    name: "an option of a child changes",
    edit: (row) => {
      configOf(childOf(row, "orders")).title = "Income";
    },
    changes: [[`title: "Orders"`, `title: "Income"`]],
  },
  {
    name: "an option is added after a commented one",
    edit: (row) => {
      configOf(childOf(row, "sales")).icon = "i-ph-coins";
    },
    changes: [
      [`"Sales" /* gross */ }`, `"Sales", /* gross */ icon: "i-ph-coins" }`],
    ],
  },
  {
    name: "an option goes, with its own comment alone",
    edit: (row) => {
      delete configOf(row).spacing;
    },
    changes: [[`\n    // breathing room\n    spacing: "4px", // tight`, ""]],
  },
  {
    name: "an element of a list goes, with its own comment alone",
    edit: (row) => {
      configOf(childOf(row, "orders")).staticSparkline = [2, 3];
    },
    changes: [[`\n        1, // monday`, ""]],
  },
  {
    name: "a child's placement changes",
    edit: (row) => {
      childOf(row, "orders").meta = { colSpan: 3 };
    },
    changes: [["colSpan: 2", "colSpan: 3"]],
  },
  {
    name: "a child goes, with its own comment alone",
    edit: (row) => {
      row.children = [childOf(row, "orders")];
    },
    changes: [
      [
        `) // two wide
    // what went out
    .child("sales", KpiCard({ title: "Sales" /* gross */ }));`,
        `) // two wide
    ;`,
      ],
    ],
  },
  {
    name: "a child is added",
    edit: (row) => {
      row.children?.push({
        name: "added",
        type: "KpiCard",
        config: { title: "New" },
      });
    },
    changes: [
      [
        `/* gross */ }));`,
        `/* gross */ }))
    .child("added", KpiCard({ title: "New" }));`,
      ],
    ],
  },
  {
    name: "nothing changes",
    edit: () => undefined,
    changes: [],
  },
];

let app: Fixture;
/** The page of the suite, holding the commented row. */
let page = "";

function draftOf(node: BlockNode): BlockDraft {
  const { name, type, controller, config, slot, meta, children } = node;
  return {
    name,
    type: type ?? undefined,
    controller,
    config,
    slot,
    meta,
    children: children?.map(draftOf),
  };
}

function describeConfigureBlock(): void {
  describe("ConfigureBlock (fails when a replaced option value is written from the patch alone)", () => {
    const card = `${PAGE}#row/orders`;
    beforeEach(() => app.write(PAGE_FILE, page));

    function pageWith(from: string, to: string): string {
      expect(page, "the page holds what changes").to.contain(from);
      return page.replace(from, () => to);
    }

    it("an element of a list goes, with its own comment alone", async () => {
      expectOk(
        await ConfigureBlock(card, { staticSparkline: [2, 3, 4] }),
        "ConfigureBlock",
      );

      expect(app.read(PAGE_FILE)).to.equal(
        pageWith(
          `
        1, // monday
        2, // tuesday
        3,
`,
          `
        2, // tuesday
        3,
        4,
`,
        ),
      );
    });

    it("a replacing patch keeps the comments of what stays", async () => {
      expectOk(
        await ConfigureBlock(
          card,
          { title: "Income", staticSparkline: [1, 3] },
          { replace: true },
        ),
        "ConfigureBlock",
      );

      expect(app.read(PAGE_FILE)).to.equal(
        pageWith(
          `"Orders", // the short name`,
          `"Income", // the short name`,
        ).replace(`\n        2, // tuesday`, ""),
      );
    });

    it("a replacing patch drops an option, with its own comment alone", async () => {
      expectOk(
        await ConfigureBlock(card, { title: "Orders" }, { replace: true }),
        "ConfigureBlock",
      );

      expect(app.read(PAGE_FILE)).to.not.contain("newest last");
      expect(app.read(PAGE_FILE)).to.contain(`"Orders", // the short name`);
    });

    for (const [from, to] of [
      [`pick<"old">("a")`, `pick<"new">("a")`],
      [`pick<"old">("a")`, `pick("a")`],
      [`text("a").as<"old">()`, `text("a").as<"new">()`],
    ]) {
      it(`a call goes from ${from} to ${to} beside a comment (fails on a merge that keeps the old type argument)`, async () => {
        const commented = pageWith(
          `title: "Orders", // the short name`,
          `title: ${from}, // the short name`,
        ).replace("@RegisterPage()", () => `${HELPERS}\n\n@RegisterPage()`);
        app.write(PAGE_FILE, commented);
        expectOk(
          await ConfigureBlock(card, { title: { $expr: to } }),
          "ConfigureBlock",
        );
        expect(app.read(PAGE_FILE)).to.equal(commented.replace(from, () => to));
      });
    }

    it("an option goes, with its own comment alone", async () => {
      expectOk(
        await ConfigureBlock(`${PAGE}#row`, { spacing: undefined }),
        "ConfigureBlock",
      );

      expect(app.read(PAGE_FILE)).to.equal(
        pageWith(`\n    // breathing room\n    spacing: "4px", // tight`, ""),
      );
    });
  });
}

describe("[unit] a save keeps the comments of the code it rewrites", function () {
  this.timeout(OP_TIMEOUT);

  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(
      await CreatePage({
        name: "board",
        displayName: "Board",
        category: "pages.shop",
      }),
      "CreatePage",
    );
    expectOk(
      await CreateResource({
        name: "ledger",
        fields: [{ name: "memo", dataType: { $dataType: "string" } }],
      }),
      "CreateResource",
    );
    page = `import { HStack, KpiCard } from "@antelopejs/interface-dms/base";\n${app
      .read(PAGE_FILE)
      .replace(/\{\}\n$/, () => `{\n${ROW}}\n`)}`;
  });

  after(() => destroyFixture());

  describe("SetPageBlocks (fails when a block is written again from its options alone)", () => {
    for (const { name, edit, changes } of SAVES) {
      it(`${name}`, async () => {
        app.write(PAGE_FILE, page);
        const { blocks } = expectOk(
          await GetPageStructure(PAGE),
          "GetPageStructure",
        );
        const [row] = blocks.map(draftOf);
        edit(row);

        expectOk(await SetPageBlocks(PAGE, { blocks: [row] }), "SetPageBlocks");

        const expected = changes.reduce((text, [from, to]) => {
          expect(text, "the page holds what changes").to.contain(from);
          return text.replace(from, () => to);
        }, page);
        expect(app.read(PAGE_FILE)).to.equal(expected);
      });
    }
  });

  describeConfigureBlock();

  describe("ConfigureField (fails when the declaration is replaced with its doc comment)", () => {
    let database = "";
    let dataApi = "";

    before(() => {
      database = app
        .read(DATABASE_FILE)
        .replace(`@Field("string") declare memo: string;`, () => COLUMN);
      dataApi = app
        .read(DATA_API_FILE)
        .replace(/@Listable\(\)\n[^;]*declare memo: string;/, () => FIELD);
      expect(database).to.contain(COLUMN);
      expect(dataApi).to.contain(FIELD);
    });

    beforeEach(() => {
      app.write(DATABASE_FILE, database);
      app.write(DATA_API_FILE, dataApi);
    });

    it("a label changes", async () => {
      expectOk(
        await ConfigureField("ledger#memo", { label: "Note" }),
        "ConfigureField",
      );

      expect(app.read(DATA_API_FILE)).to.equal(
        dataApi.replace(`name: "Memo"`, `name: "Note"`),
      );
      expect(app.read(DATABASE_FILE)).to.equal(database);
    });

    it("a decorator goes and another comes, on both classes", async () => {
      expectOk(
        await ConfigureField("ledger#memo", {
          listable: false,
          sortable: true,
          indexed: true,
        }),
        "ConfigureField",
      );

      expect(app.read(DATA_API_FILE)).to.contain(
        FIELD.replace("@Listable() // in the grid\n  ", "").replace(
          "\n  /* may be empty */",
          "\n  @Sortable()\n  /* may be empty */",
        ),
      );
      expect(app.read(DATABASE_FILE)).to.contain(
        COLUMN.replace("@Field", "@Index() @Field"),
      );
    });
  });
});
