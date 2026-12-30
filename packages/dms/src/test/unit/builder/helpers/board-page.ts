import fs from "node:fs";
import path from "node:path";
import type {
  BlockDraft,
  BlockNode,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import {
  AddBlock,
  CreateCategory,
  CreatePage,
  CreateResource,
  GetPageStructure,
  SetPageBlocks,
} from "../../../../implementations/dms-builder";
import {
  createFixture,
  expectOk,
  type Fixture,
  type FixtureOptions,
} from "../harness";

export const PAGE = "/shop/board";
export const PAGE_FILE = "board/page.ts";

export async function createShopCategory(module?: string): Promise<void> {
  const input: Parameters<typeof CreateCategory>[0] = {
    name: "shop",
    displayName: "Shop",
  };
  if (module) {
    input.module = module;
  }
  expectOk(await CreateCategory(input), "CreateCategory");
}

export async function createShopPage(
  name = "board",
  displayName = "Board",
  module?: string,
): Promise<void> {
  const input: Parameters<typeof CreatePage>[0] = {
    name,
    displayName,
    category: "pages.shop",
  };
  if (module) {
    input.module = module;
  }
  expectOk(await CreatePage(input), "CreatePage");
}

export async function createBoardPage(module?: string): Promise<void> {
  await createShopCategory(module);
  await createShopPage("board", "Board", module);
}

export async function createBoardFixture(
  options?: FixtureOptions,
): Promise<Fixture> {
  const app = createFixture(options);
  await createBoardPage();
  return app;
}

export async function createSimpleResource(
  name: string,
  fields: [string, string][],
  extra: { module?: string; schema?: string } = {},
): Promise<void> {
  expectOk(
    await CreateResource({
      name,
      ...extra,
      fields: fields.map(([fieldName, $dataType]) => ({
        name: fieldName,
        dataType: { $dataType },
      })),
    }),
    `CreateResource ${name}`,
  );
}

export async function createBoardWithOrder(
  fields: [string, string][],
): Promise<Fixture> {
  const app = createFixture();
  await createBoardPage();
  await createSimpleResource("order", fields);
  return app;
}

export function writeHandPage(
  app: Fixture,
  folder: string,
  source: string,
  extraFiles: Record<string, string> = {},
): void {
  fs.mkdirSync(path.join(app.root, "src", folder), { recursive: true });
  for (const [relative, content] of Object.entries(extraFiles)) {
    app.write(`${folder}/${relative}`, content);
  }
  app.write(`${folder}/page.ts`, source);
  app.write("index.ts", `import "./${folder}/page";\n\nexport {};\n`);
}

export function asBlockDrafts(blocks: readonly BlockNode[]): BlockDraft[] {
  return blocks.map((block) => ({
    name: block.name,
    type: block.type ?? undefined,
    config: block.config,
  }));
}

export function failedFiles(result: OpResult<unknown>): string[] {
  return !result.ok && result.error.code === "typecheck_failed"
    ? result.error.diagnostics.map((diagnostic) =>
        path.normalize(diagnostic.file),
      )
    : [];
}

export async function addBannerBlock(name: string) {
  return AddBlock({
    page: PAGE,
    name,
    type: "Banner",
    config: { title: name },
  });
}

export async function createLabelsBoard(
  installPackage: (app: Fixture) => void,
): Promise<Fixture> {
  const app = createFixture();
  installPackage(app);
  app.write(
    "labels.ts",
    `import { label } from "fixture-labels";\n\nexport const status = label("draft");\n`,
  );
  await createBoardPage();
  return app;
}

export async function revenueKpiBlock(): Promise<BlockNode> {
  const { blocks } = expectOk(await GetPageStructure(PAGE), "GetPageStructure");
  const [block] = blocks;
  expect(block?.name).to.equal("revenueKpi");
  return block;
}

export function handWriteRevenueKpi(app: Fixture, options: string): void {
  const page = app.read(PAGE_FILE);
  const written = page.replace(
    /static revenueKpi = KpiCard\([^;]*\);/,
    `static revenueKpi = KpiCard({ ${options} });`,
  );
  expect(written, "the fixture holds the block").to.not.equal(page);
  app.write(PAGE_FILE, written);
}

export async function saveRevenueKpi(
  app: Fixture,
  config: NonNullable<BlockDraft["config"]>,
): Promise<string> {
  const { version } = expectOk(
    await GetPageStructure(PAGE),
    "GetPageStructure",
  );
  expectOk(
    await SetPageBlocks(
      PAGE,
      { blocks: [{ name: "revenueKpi", type: "KpiCard", config }] },
      { expectedVersion: version },
    ),
    "SetPageBlocks",
  );
  return app.read(PAGE_FILE);
}

export async function createRevenueBoard(
  headerLines: string[],
  beforeBoard?: (app: Fixture) => void,
): Promise<Fixture> {
  const app = createFixture();
  beforeBoard?.(app);
  await createBoardPage();
  expectOk(
    await SetPageBlocks(PAGE, {
      blocks: [
        { name: "revenueKpi", type: "KpiCard", config: { title: "Revenue" } },
      ],
    }),
    "SetPageBlocks",
  );
  const page = app
    .read(PAGE_FILE)
    .replace("@RegisterPage(", [...headerLines, "@RegisterPage("].join("\n"));
  app.write(PAGE_FILE, page);
  return app;
}
