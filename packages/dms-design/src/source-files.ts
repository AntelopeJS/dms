import type { z } from "zod";
import type { DesignIssue } from "./design-error";
import { type JsonValue, parseJson } from "./json";

type FileRead = { readonly text: string } | { readonly refused: string };

export type FileReader = (file: string) => FileRead | undefined;

export interface SourceFiles {
  readonly read: FileReader;
  readonly issues: DesignIssue[];
  readonly files: string[];
}

export function readText(
  source: SourceFiles,
  file: string,
): string | undefined {
  const read = source.read(file);
  if (read === undefined || "refused" in read) {
    source.issues.push({ file, message: read?.refused ?? "does not exist" });
    return undefined;
  }
  if (!source.files.includes(file)) source.files.push(file);
  return read.text;
}

export function readJson(
  source: SourceFiles,
  file: string,
): JsonValue | undefined {
  const text = readText(source, file);
  if (text === undefined) return undefined;
  const json = parseJson(text);
  if (json instanceof Error) {
    source.issues.push({ file, message: `is not valid JSON: ${json.message}` });
    return undefined;
  }
  return json;
}

function issueAt(
  file: string,
  path: readonly PropertyKey[],
  message: string,
): DesignIssue {
  return path.length === 0
    ? { file, message }
    : { file, path: path.map(String).join("."), message };
}

export function schemaIssues(
  file: string,
  error: z.ZodError,
  at: readonly PropertyKey[] = [],
): DesignIssue[] {
  return error.issues.flatMap((issue) =>
    issue.code === "unrecognized_keys"
      ? issue.keys.map((key) =>
          issueAt(file, [...at, ...issue.path, key], "is not a known field"),
        )
      : [issueAt(file, [...at, ...issue.path], issue.message)],
  );
}
