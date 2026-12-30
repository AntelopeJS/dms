import { expect } from "chai";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { startBuilder } from "../../../../builder";
import { getBuilderConfig, setBuilderConfig } from "../../../../config";
import { AddQuery } from "../../../../implementations/dms-builder";
import { recordLaunchEnvironment } from "../../../../implementations/dms-builder/engine";
import { callTool } from "../../../helpers/design-tools";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "../harness";
import {
  createBoardPage,
  createShopPage,
  createSimpleResource,
  PAGE,
  PAGE_FILE,
} from "./board-page";

export { PAGE, PAGE_FILE };
export const PAGE_ROUTES = "/dms/pages/shop/board";
export const DRIFT_PAGE = "/shop/drift";
export const DRIFT_FILE = "drift/page.ts";
export const ALLOWED_LOAD = "/api/builder/list";
export const FOREIGN_LOAD = "/api/builder/database/connections";
export const CONNECT_CHECK = "/api/builder/database/connections/check";
export const ATTACKER_URL = { url: "mongodb://attacker.invalid:27017/stolen" };
export const OP_TIMEOUT = 120_000;

const RefusalSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.literal("invalid_config"),
    issues: z.array(z.object({ pointer: z.string(), message: z.string() })),
  }),
});

let app: Fixture;
let configured: ReturnType<typeof getBuilderConfig>;
let declaredQueryRoute = "";

/** Calls a builder tool once, as an agent in MCP mode does. */
export async function call(name: string, args: JsonValue) {
  const { texts, isError } = await callTool(name, args, {
    sessionId: "test-session",
  });
  return { text: texts.join(""), isError: isError ? true : undefined };
}

/** The pointers of the refused options, failing when the call was not refused. */
export async function refusedPointers(name: string, args: JsonValue) {
  const { text, isError } = await call(name, args);
  expect(isError, text).to.equal(true);
  return RefusalSchema.parse(JSON.parse(text)).error.issues.map(
    ({ pointer }) => pointer,
  );
}

/** A Form for the board page, with one text field and these options over it. */
export function addForm(name: string, config: Record<string, JsonValue>) {
  return {
    page: PAGE,
    name,
    type: "Form",
    config: {
      title: "Reconnect",
      kind: "action",
      fields: [{ id: "note", label: "Note", type: { $dataType: "string" } }],
      ...config,
    },
  };
}

/** A page and a resource named `builder`, whose DataAPI sits at `/api/builder`, with the engine behind the interface. */
export async function createShop(): Promise<void> {
  configured = getBuilderConfig();
  app = createFixture();
  setBuilderConfig({ ...getBuilderConfig(), enabled: true });
  await startBuilder(false, "test");
  await createBoardPage();
  await createShopPage("drift", "Drift");
  await createSimpleResource("builder", [["title", "string"]]);
  declaredQueryRoute = expectOk(
    await AddQuery(PAGE, {
      name: "titles",
      resource: "builder",
      template: "count",
    }),
    "AddQuery",
  ).route;
}

/** Puts back the refusing interface the test runtime started with. */
export async function destroyShop(): Promise<void> {
  destroyFixture();
  setBuilderConfig(configured);
  await startBuilder(false, "test");
  recordLaunchEnvironment(undefined);
}

/** The root of the shop's app, which holds its `tsconfig.json` and `src`. */
export function shopRoot(): string {
  return app.root;
}

/** An emitted file of the shop's app, relative to its `src`. */
export function readShop(relativePath: string): string {
  return app.read(relativePath);
}

/** Writes an emitted file of the shop's app back, relative to its `src`. */
export function writeShop(relativePath: string, text: string): void {
  app.write(relativePath, text);
}

/** The route of the count query the board page declares. */
export function queryRoute(): string {
  return declaredQueryRoute;
}
