import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";
import {
  REMOVED_OPTIONS,
  SPEC_OPTIONS,
  WRONG_VIEW_OPTIONS,
} from "./helpers/calendar-options.mjs";

const SNIPPETS = join(
  import.meta.dirname,
  "calendar-snippets.virtual.ts",
).replaceAll("\\", "/");
const IMPORT = 'import type { CalendarProps } from "../dist/base/calendar";';

const COMPILER_OPTIONS = {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  types: [],
};

/**
 * Compiles each value as the options of `Calendar`, in one program.
 *
 * @param {unknown[]} values
 * @returns {string[][]} The messages TypeScript reports for each value, none when it compiles.
 */
function compileOptions(values) {
  const lines = values.map(
    (value, index) =>
      `const snippet${index}: CalendarProps = ${JSON.stringify(value)};`,
  );
  const source = [IMPORT, ...lines].join("\n");
  const host = ts.createCompilerHost(COMPILER_OPTIONS);
  const readFile = host.readFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const getSourceFile = host.getSourceFile.bind(host);
  host.readFile = (name) => (name === SNIPPETS ? source : readFile(name));
  host.fileExists = (name) => name === SNIPPETS || fileExists(name);
  host.getSourceFile = (name, ...rest) =>
    name === SNIPPETS
      ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2022)
      : getSourceFile(name, ...rest);
  const program = ts.createProgram([SNIPPETS], COMPILER_OPTIONS, host);
  const file = program.getSourceFile(SNIPPETS);
  assert.ok(file, "The snippets were not compiled");
  const messages = values.map(() => []);
  for (const diagnostic of ts.getPreEmitDiagnostics(program, file)) {
    const { line } = file.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    const text = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
    if (line === 0) assert.fail(`The import does not compile: ${text}`);
    messages[line - 1].push(text);
  }
  return messages;
}

const removed = Object.entries(REMOVED_OPTIONS).filter(
  ([name]) => name !== "an unknown option of a nested object",
);

const compiled = compileOptions([
  SPEC_OPTIONS,
  { toolbar: false, sidebar: false },
  ...removed.map(([, options]) => options),
  ...WRONG_VIEW_OPTIONS.map(({ view }) => ({ views: [view] })),
]);
const [accepted, falsy, ...refused] = compiled;
const refusedRemoved = refused.slice(0, removed.length);
const refusedViews = refused.slice(removed.length);

await test("every option of the contract compiles (fails a type that drops an option the contract lists)", () => {
  assert.deepEqual(accepted, []);
  assert.deepEqual(falsy, []);
});

for (const [index, [name]] of removed.entries()) {
  await test(`TypeScript refuses ${name} (fails an options type that keeps the old key or lets any key through)`, () => {
    assert.ok(
      refusedRemoved[index]?.length,
      `${name} compiled as an option of Calendar`,
    );
  });
}

for (const [index, { option, view }] of WRONG_VIEW_OPTIONS.entries()) {
  await test(`TypeScript refuses ${option} on a ${view.type} view, naming it (fails a view type that reads one bag of options)`, () => {
    const messages = refusedViews[index] ?? [];
    assert.ok(
      messages.some((message) =>
        new RegExp(`'"?${option}"?' does not exist`).test(message),
      ),
      `${option} on a ${view.type} view: ${messages.join("\n") || "it compiled"}`,
    );
  });
}
