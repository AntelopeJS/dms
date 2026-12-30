import assert from "node:assert/strict";
import ts from "typescript";

/**
 * Compiles a single virtual TypeScript file against disk declarations.
 *
 * @param {string} filePath
 * @param {string} source
 * @param {ts.CompilerOptions} options
 * @returns {{ file: ts.SourceFile, diagnostics: readonly ts.Diagnostic[] }}
 */
export function compileVirtual(filePath, source, options) {
  const normalized = filePath.replaceAll("\\", "/");
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const getSourceFile = host.getSourceFile.bind(host);
  host.fileExists = (name) =>
    name.replaceAll("\\", "/") === normalized || fileExists(name);
  host.readFile = (name) =>
    name.replaceAll("\\", "/") === normalized ? source : readFile(name);
  host.getSourceFile = (name, languageVersion, ...rest) =>
    name.replaceAll("\\", "/") === normalized
      ? ts.createSourceFile(name, source, languageVersion)
      : getSourceFile(name, languageVersion, ...rest);
  const program = ts.createProgram([normalized], options, host);
  const file = program.getSourceFile(normalized);
  assert.ok(file, `${normalized} was not compiled`);
  return { file, diagnostics: ts.getPreEmitDiagnostics(program, file) };
}
