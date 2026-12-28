import { expect } from "chai";
import type { BuilderError, OpResult } from "@antelopejs/interface-dms-builder";
import {
  AddBlock,
  ComposePage,
  ConfigureBlock,
  CreateCategory,
  CreatePage,
  MoveBlock,
  RemoveBlock,
  SetPageBlocks,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

interface Operation {
  name: string;
  run: () => Promise<OpResult<unknown>>;
}

const PAGE = "/shop/board";
const PAGE_FILE = "board/page.ts";
const SHARED_FILE = "board/shared.ts";
const OP_TIMEOUT = 60_000;
const CARD = { type: "KpiCard", config: { title: "New" } };
const NEW_CARD = `KpiCard({ title: "New" })`;

const ORDERS = `
    // what came in
    .child("orders", KpiCard({ title: "Orders" }), { colSpan: 2 }) // two wide`;
const OPEN = `
    .action("open", { title: "Open" })`;
const SALES = `
    .child("sales", KpiCard({ title: "Sales" }))`;
const NAMED = `
    .meta({ name: "row" })`;
const ROW = `HStack()${ORDERS}${OPEN}${SALES}${NAMED}`;
const SIDE = `HStack().action("shut", { title: "Shut" })`;

const SHARED = `import { HStack, KpiCard } from "@antelopejs/interface-dms/base";

export const card = KpiCard({ title: "Card" });
export const shared = HStack().child("inner", KpiCard({ title: "Inner" }));
`;

const WRITES: (Operation & { row: string; side?: string })[] = [
  {
    name: "AddBlock at the end",
    run: () =>
      AddBlock({
        page: PAGE,
        parent: `${PAGE}#row`,
        name: "added",
        ...CARD,
      }),
    row: `HStack()${ORDERS}${OPEN}${SALES}
    .child("added", ${NEW_CARD})${NAMED}`,
  },
  {
    name: "AddBlock before the first child",
    run: () =>
      AddBlock({
        page: PAGE,
        parent: `${PAGE}#row`,
        name: "added",
        index: 0,
        ...CARD,
      }),
    row: `HStack()
    .child("added", ${NEW_CARD})${ORDERS}${OPEN}${SALES}${NAMED}`,
  },
  {
    name: "ComposePage",
    run: () =>
      ComposePage({
        page: PAGE,
        parent: `${PAGE}#row`,
        blocks: [{ name: "added", ...CARD }],
      }),
    row: `HStack()${ORDERS}${OPEN}${SALES}
    .child("added", ${NEW_CARD})${NAMED}`,
  },
  {
    name: "MoveBlock within it",
    run: () =>
      MoveBlock(`${PAGE}#row/sales`, { parent: `${PAGE}#row`, index: 0 }),
    row: `HStack()${SALES}${ORDERS}${OPEN}${NAMED}`,
  },
  {
    name: "MoveBlock to another container, whose last line then ends in the block's comment",
    run: () =>
      MoveBlock(`${PAGE}#row/orders`, { parent: `${PAGE}#side`, index: 0 }),
    row: `HStack()${OPEN}${SALES}${NAMED}`,
    side: `${SIDE}${ORDERS}\n`,
  },
  {
    name: "RemoveBlock",
    run: () => RemoveBlock(`${PAGE}#row/sales`),
    row: `HStack()${ORDERS}${OPEN}${NAMED}`,
  },
];

const SHARED_BLOCK = `${PAGE}#shared`;
const REFUSALS: (Operation & { path: string })[] = [
  {
    name: "AddBlock under it",
    run: () =>
      AddBlock({ page: PAGE, parent: SHARED_BLOCK, name: "added", ...CARD }),
    path: SHARED_BLOCK,
  },
  {
    name: "MoveBlock onto it",
    run: () =>
      MoveBlock(`${PAGE}#row/orders`, { parent: SHARED_BLOCK, index: 0 }),
    path: SHARED_BLOCK,
  },
  {
    name: "MoveBlock out of it",
    run: () =>
      MoveBlock(`${SHARED_BLOCK}/inner`, { parent: `${PAGE}#row`, index: 0 }),
    path: `${SHARED_BLOCK}/inner`,
  },
  {
    name: "RemoveBlock of its child",
    run: () => RemoveBlock(`${SHARED_BLOCK}/inner`),
    path: `${SHARED_BLOCK}/inner`,
  },
  {
    name: "ConfigureBlock on it",
    run: () => ConfigureBlock(SHARED_BLOCK, { wrap: true }),
    path: SHARED_BLOCK,
  },
  {
    name: "ConfigureBlock on a child of the page's own container",
    run: () => ConfigureBlock(`${PAGE}#row/card`, { title: "New" }),
    path: `${PAGE}#row/card`,
  },
];

const MISNAMED: (Operation & { pointer: string })[] = [
  {
    name: "AddBlock on the page",
    pointer: "/name",
    run: () => AddBlock({ page: PAGE, name: "my-card", ...CARD }),
  },
  {
    name: "AddBlock under a container",
    pointer: "/name",
    run: () =>
      AddBlock({
        page: PAGE,
        parent: `${PAGE}#row`,
        name: "my-card",
        ...CARD,
      }),
  },
  {
    name: "ComposePage",
    pointer: "/blocks/0/name",
    run: () =>
      ComposePage({ page: PAGE, blocks: [{ name: "my-card", ...CARD }] }),
  },
];

const HIDDEN = { name: "_card", ...CARD };

const HIDDEN_NAMES: (Operation & { pointer: string })[] = [
  {
    name: "AddBlock",
    pointer: "/name",
    run: () => AddBlock({ page: PAGE, ...HIDDEN }),
  },
  {
    name: "ComposePage",
    pointer: "/blocks/0/name",
    run: () => ComposePage({ page: PAGE, blocks: [HIDDEN] }),
  },
  {
    name: "SetPageBlocks",
    pointer: "/blocks/0/name",
    run: () => SetPageBlocks(PAGE, { blocks: [HIDDEN] }),
  },
];

let app: Fixture;
let emptyPage = "";

function pageOf(statics: Record<string, string>, imports = ""): string {
  const members = Object.entries(statics)
    .map(([name, value]) => `  static ${name} = ${value};\n`)
    .join("");
  return `import { HStack, KpiCard } from "@antelopejs/interface-dms/base";\n${imports}${emptyPage.replace(/\{\}\n$/, () => `{\n${members}}\n`)}`;
}

function errorOf(result: OpResult<unknown>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

function refusesNamesAPageCannotHold(): void {
  it("SetPageBlocks points at the second of two children of one name (fails when the pointer leaves out children)", async () => {
    app.write(PAGE_FILE, pageOf({}));
    const twin = { name: "twin", ...CARD };

    const result = await SetPageBlocks(PAGE, {
      blocks: [
        { name: "first", ...CARD },
        { name: "row", type: "HStack", children: [twin, twin] },
      ],
    });

    expect(errorOf(result)).to.deep.equal({
      code: "invalid_config",
      issues: [
        {
          pointer: "/blocks/1/children/1/name",
          message: 'duplicate name "twin"',
        },
      ],
    });
  });

  describe("a name that starts with _ is refused for a top-level block, which the page would leave out, and kept for a child (fails when the block is written and never shows)", () => {
    for (const { name, pointer, run } of HIDDEN_NAMES) {
      it(`${name}`, async () => {
        const page = pageOf({ row: ROW });
        app.write(PAGE_FILE, page);

        const result = await run();

        expect(app.read(PAGE_FILE)).to.equal(page);
        expect(errorOf(result)).to.deep.equal({
          code: "invalid_config",
          issues: [
            {
              pointer,
              message:
                '"_card" cannot name a top-level block: a page leaves out a static whose name starts with "_"',
            },
          ],
        });
      });
    }

    it("ComposePage under a container", async () => {
      app.write(PAGE_FILE, pageOf({ row: ROW }));

      const composed = expectOk(
        await ComposePage({
          page: PAGE,
          parent: `${PAGE}#row`,
          blocks: [HIDDEN],
        }),
        "ComposePage",
      );

      expect(composed.blocks.map(({ path }) => path)).to.deep.equal([
        `${PAGE}#row/_card`,
      ]);
    });
  });
}

describe("[unit] writing a container's children keeps the code around them", function () {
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
    emptyPage = app.read(PAGE_FILE);
    app.write(SHARED_FILE, SHARED);
  });

  after(() => destroyFixture());

  describe("a container with other chained calls and comments (fails when the chain is rebuilt from its children alone)", () => {
    for (const { name, run, row, side = SIDE } of WRITES) {
      it(`${name}`, async () => {
        app.write(PAGE_FILE, pageOf({ row: ROW, side: SIDE }));

        expectOk(await run(), name);

        expect(app.read(PAGE_FILE)).to.equal(pageOf({ row, side }));
      });
    }
  });

  describe("a block declared in another file answers opaque_target and leaves both files as they were (fails when the write follows the constant out of the page)", () => {
    for (const { name, run, path } of REFUSALS) {
      it(`${name}`, async () => {
        const page = pageOf(
          {
            shared: "shared",
            row: `HStack().child("orders", KpiCard({ title: "Orders" })).child("card", card)`,
          },
          `import { card, shared } from "./shared";\n`,
        );
        app.write(PAGE_FILE, page);

        const result = await run();

        expect(app.read(PAGE_FILE)).to.equal(page);
        expect(app.read(SHARED_FILE)).to.equal(SHARED);
        expect(errorOf(result)).to.deep.equal({ code: "opaque_target", path });
      });
    }
  });

  describe("a block moved next to one of its name answers duplicate_name (fails when the move writes a second child of that name)", () => {
    const TAKEN = `HStack().child("orders", KpiCard({ title: "Others" }))`;

    it("MoveBlock to another container", async () => {
      const page = pageOf({ row: ROW, side: TAKEN });
      app.write(PAGE_FILE, page);

      const result = await MoveBlock(`${PAGE}#row/orders`, {
        parent: `${PAGE}#side`,
        index: 0,
      });

      expect(app.read(PAGE_FILE)).to.equal(page);
      expect(errorOf(result)).to.deep.equal({
        code: "duplicate_name",
        name: "orders",
        scope: "siblings",
      });
    });
  });

  describe("a block name that is no identifier answers invalid_config (fails when AddBlock writes the name unchecked)", () => {
    for (const { name, pointer, run } of MISNAMED) {
      it(`${name}`, async () => {
        const page = pageOf({ row: ROW });
        app.write(PAGE_FILE, page);

        const result = await run();

        expect(app.read(PAGE_FILE)).to.equal(page);
        expect(errorOf(result)).to.deep.equal({
          code: "invalid_config",
          issues: [
            {
              pointer,
              message:
                '"my-card" is not a valid block name; expected an identifier',
            },
          ],
        });
      });
    }
  });

  refusesNamesAPageCannotHold();
});
