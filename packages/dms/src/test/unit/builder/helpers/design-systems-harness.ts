import fs from "node:fs";
import path from "node:path";
import { filesUnder } from "../../../helpers/design-versions";
import { designPath } from "./design-harness";

export function projectPath(...parts: string[]): string {
  return path.join(path.dirname(designPath("")), ...parts);
}

export function writeProjectFile(text: string, ...parts: string[]): void {
  fs.mkdirSync(path.dirname(projectPath(...parts)), { recursive: true });
  fs.writeFileSync(projectPath(...parts), text);
}

export function createMockup(name: string, design?: string): void {
  fs.mkdirSync(projectPath("mockups", name), { recursive: true });
  fs.writeFileSync(
    projectPath("mockups", name, "spec.json"),
    `${JSON.stringify({ version: 1, title: name, pages: [], ...(design !== undefined && { design }) })}\n`,
  );
}

/** The bytes of a file under the fixture project's root. */
export function projectFile(...parts: string[]): Buffer {
  return fs.readFileSync(projectPath(...parts));
}

/** Every file under `folder` of the fixture project, by path relative to it, with its bytes as base64. */
export function folderSnapshot(...parts: string[]): Map<string, string> {
  return filesUnder(projectPath(...parts));
}
