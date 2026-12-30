import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "chai";
import ts from "typescript";
import {
  compileSpec,
  compileSpecWithModules,
  type Json,
  type JsonObject,
  type MockupIssue,
  mockupNameSchema,
  parseSpec,
  WARNING_HINT_MAX,
  WARNING_TITLE_MAX,
} from "../../mockup";
import { moduleContext } from "./mockup-modules";

export const DEMO = mockupNameSchema.parse("demo");

export const ROWS = [{ _id: "o1", customer: "Acme", total: 120 }];

export const COLUMNS = {
  customer: { type: "string" },
  total: { type: "number" },
};

export function spec(
  tree: Json[],
  fixtures: JsonObject = { orders: ROWS },
  page: JsonObject = {},
  extra: JsonObject = {},
): JsonObject {
  return {
    version: 1,
    ...extra,
    pages: [{ id: "home", title: "Home", fixtures, ...page, tree }],
  };
}

export function table(options: JsonObject = {}): JsonObject {
  return {
    type: "TableView",
    options: {
      caption: "Orders",
      fetchUrl: "fixture:orders",
      columns: COLUMNS,
      ...options,
    },
  };
}

export function form(options: JsonObject = {}): JsonObject {
  return {
    type: "Form",
    options: { fields: [{ id: "a", type: "string" }], ...options },
  };
}

export function resourceForm(options: JsonObject = {}): JsonObject {
  return {
    type: "ResourceForm",
    options: {
      mode: "edit",
      fetchUrl: "fixture:order",
      fields: [{ id: "customer", label: "Customer", type: "string" }],
      ...options,
    },
  };
}

export function parsed(input: Json) {
  const read = parseSpec(JSON.stringify(input));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return read.spec;
}

/** The issues the compiler reports for `input`, which must parse. */
export function compiled(input: Json): MockupIssue[] {
  return compileSpec(DEMO, parsed(input)).issues;
}

export function refusedText(text: string): MockupIssue[] {
  const read = parseSpec(text);
  return read.ok ? [] : read.issues;
}

/** The issues of reading `input` as written, when it does not parse. */
export function refused(input: JsonObject): MockupIssue[] {
  return refusedText(JSON.stringify(input));
}

/** The issues of compiling `input` against the modules the unit tests run. */
export function withModules(input: JsonObject): Promise<MockupIssue[]> {
  return compileSpecWithModules(DEMO, parsed(input), {
    load: async () => moduleContext(),
  }).then(({ issues }) => issues);
}

export const customPage = (extra: JsonObject): JsonObject => ({
  id: "c",
  title: "Custom",
  ...extra,
});

export const pages = (...list: JsonObject[]): JsonObject => ({
  version: 1,
  pages: list,
});

export const plain = (id: string, extra: JsonObject = {}): JsonObject => ({
  id,
  title: id,
  tree: [],
  ...extra,
});

export const settingsPage = (extra: JsonObject): JsonObject =>
  plain("settings-page", { settings: true, ...extra });

export const NESTED = `${"[".repeat(110)}${"]".repeat(110)}`;

export const ENTITIES = {
  orders: { fields: { total: { type: "number" } } },
  customers: { fields: { name: { type: "string" } } },
};

export const entityRows = (
  entity: string,
  rows: JsonObject[],
  extra: JsonObject = {},
): JsonObject =>
  spec([], { orders: { entity, rows } }, {}, { entities: ENTITIES, ...extra });

export const WRITING = table({ rowActions: { add: true } });

export const rowActions = (action: JsonObject): JsonObject =>
  table({ rowActions: { custom: [action] } });

export const linesPages = (
  options: JsonObject,
  order: JsonObject,
): JsonObject => ({
  version: 1,
  pages: [
    {
      id: "orders",
      title: "Orders",
      fixtures: { orders: ROWS, lines: [{ _id: "l1", orderId: "o1" }] },
      tree: [],
    },
    {
      id: "order",
      title: "Order",
      parent: "orders",
      menu: false,
      ...order,
      tree: [
        {
          type: "TableView",
          options: {
            caption: "Lines",
            fetchUrl: "fixture:lines",
            columns: {
              orderId: { type: "string", filterable: true },
              ref: { type: "string" },
            },
            ...options,
          },
        },
      ],
    },
  ],
});

export const subPage = (id: string, route?: string): JsonObject => ({
  id,
  title: id,
  menu: false,
  parent: "home",
  ...(route !== undefined && { route }),
  tree: [],
});

export const formPages = (
  pagesOption: JsonObject,
  rest: JsonObject[],
): JsonObject =>
  pages(
    {
      id: "home",
      title: "Home",
      fixtures: { orders: ROWS },
      tree: [
        table({
          rowActions: { add: true, edit: true, details: true },
          formContainer: { type: "page", pages: pagesOption },
        }),
      ],
    },
    ...rest,
  );

export const rowPage = (mode: string, id: string): JsonObject => ({
  id,
  title: id,
  menu: false,
  parent: "home",
  route: ":id",
  fixtures: { order: ROWS[0] },
  tree: [resourceForm({ mode })],
});

/** A producer of issues: the compile or the read of one spec. */
export type Producer = () => MockupIssue[] | Promise<MockupIssue[]>;

/**
 * Registers one case per `[kind, producer]`: each issue the producer answers
 * has a non-empty title and hint within the menu caps, with no JSON, backtick
 * or tool name.
 */
export function describeIssueText(
  title: string,
  cases: ReadonlyArray<[string, Producer]>,
): void {
  describe(title, () => {
    for (const [kind, issues] of cases) {
      it(`heads the issue of ${kind} with a non-empty title and hint, with no JSON, backtick or tool name (fails when a producer sends no title or hint, or leaks syntax or tool names)`, async () => {
        const found = await issues();

        expect(found, "the case produced no issue").to.not.have.length(0);
        for (const { title: head, hint } of found) {
          expect(head).to.be.a("string").and.not.equal("");
          expect(hint).to.be.a("string").and.not.equal("");
          expect(head.length, head).to.be.at.most(WARNING_TITLE_MAX);
          expect(hint.length, hint).to.be.at.most(WARNING_HINT_MAX);
          for (const text of [head, hint]) {
            expect(text).to.not.match(/[{}`\n]|mockup_|"op"/);
          }
        }
      });
    }
  });
}

const FORBIDDEN_USER_TEXT = /[{}`\n]|mockup_|"op"/;
const MOCKUP_SOURCE_DIR = join(__dirname, "../../../src/mockup");

function collectStringChunks(node: ts.Node, out: string[]): void {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    out.push(node.text);
    return;
  }
  if (ts.isTemplateExpression(node)) {
    out.push(node.head.text);
    for (const span of node.templateSpans) {
      out.push(span.literal.text);
      collectStringChunks(span.expression, out);
    }
    return;
  }
  if (ts.isConditionalExpression(node)) {
    collectStringChunks(node.whenTrue, out);
    collectStringChunks(node.whenFalse, out);
    return;
  }
  if (ts.isBinaryExpression(node)) {
    collectStringChunks(node.left, out);
    collectStringChunks(node.right, out);
  }
}

function isEmptyLiteral(node: ts.Expression): boolean {
  return (
    (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
    node.text.trim() === ""
  );
}

/** Checks every `userText(...)` literal under `src/mockup/` for empty or forbidden text. */
export function scanUserTextLiterals() {
  const violations: string[] = [];
  let calls = 0;
  for (const file of readdirSync(MOCKUP_SOURCE_DIR)
    .filter((name) => name.endsWith(".ts"))
    .sort()) {
    const full = join(MOCKUP_SOURCE_DIR, file);
    const source = ts.createSourceFile(
      full,
      readFileSync(full, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "userText"
      ) {
        calls += 1;
        const line =
          source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        for (const arg of node.arguments) {
          if (isEmptyLiteral(arg)) {
            violations.push(`${file}:${line} has an empty userText argument`);
          }
          const chunks: string[] = [];
          collectStringChunks(arg, chunks);
          for (const text of chunks) {
            if (FORBIDDEN_USER_TEXT.test(text)) {
              violations.push(
                `${file}:${line} forbidden text ${JSON.stringify(text)}`,
              );
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { calls, violations };
}
