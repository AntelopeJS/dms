import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GetBlockType } from "@antelopejs/interface-dms/base/block-types";
import { Parser } from "parse5";
import { z } from "zod";
import { type Json, jsonSchema, type MockupIssue } from "../../mockup";

/** `packages/dms`, from `dist/test/helpers`. */
const PACKAGE_ROOT = join(__dirname, "..", "..", "..");

/** The shipped `data/` directory: the example spec is the mockup `mockup-example`. */
export const MOCKUP_DATA_DIR = join(PACKAGE_ROOT, "data");

/** The name the example spec is read under, its directory in `data/`. */
export const EXAMPLE_MOCKUP = "mockup-example";

/** The example spec's file, as shipped. */
export function shippedExampleSpec(): Json {
  return jsonSchema.parse(
    JSON.parse(
      readFileSync(join(MOCKUP_DATA_DIR, EXAMPLE_MOCKUP, "spec.json"), "utf8"),
    ),
  );
}

const docsExamplesSchema = z.record(
  z.string(),
  z.object({ type: z.string() }).passthrough(),
);

/** How many pages one spec holds at most. */
const PAGES_PER_SPEC = 50;

/**
 * Specs with one page per docs example whose block needs no controller and
 * that no factory function built, titled by the example's key, as many as
 * the page limit takes. A factory serialized the options of such an example
 * (`Matrix`, `TableView.fromSource`), and a spec writes the options of a block
 * as its schema declares them. The docs keep their frame `width`, which is
 * not part of a node.
 */
export function docsExamplesSpecTexts(): string[] {
  const examples = docsExamplesSchema.parse(
    JSON.parse(
      readFileSync(join(PACKAGE_ROOT, "docs-data", "examples.json"), "utf8"),
    ),
  );
  const pages = Object.entries(examples)
    .filter(
      ([, example]) =>
        example.factory === undefined &&
        !GetBlockType(example.type)?.controllerArg,
    )
    .map(([key, example], index) => {
      const { width: _width, ...node } = example;
      return {
        id: `example-${index}`,
        title: key,
        description: key,
        tree: [node],
      };
    });
  const specs: string[] = [];
  for (let start = 0; start < pages.length; start += PAGES_PER_SPEC) {
    const chunk = pages.slice(start, start + PAGES_PER_SPEC);
    specs.push(JSON.stringify({ version: 1, pages: chunk }));
  }
  return specs;
}

/** The issues as the write tools answer them: each pointer and sentence, without the Problems menu's title and hint. */
export function agentText(
  issues: readonly Pick<MockupIssue, "path" | "message">[],
): Array<Pick<MockupIssue, "path" | "message">> {
  return issues.map(({ path, message }) => ({ path, message }));
}

/** How many documents parse5 parsed while `run` ran: each sketch check and CSS read parses its markup once. */
export async function htmlParsesDuring(
  run: () => Promise<void>,
): Promise<number> {
  const kept = Object.getOwnPropertyDescriptor(Parser, "parse");
  const parse = Parser.parse.bind(Parser);
  let count = 0;
  Reflect.set(Parser, "parse", (...args: Parameters<typeof parse>) => {
    count++;
    return parse(...args);
  });
  try {
    await run();
  } finally {
    if (kept) Object.defineProperty(Parser, "parse", kept);
  }
  return count;
}
