import fs from "node:fs";
import path from "node:path";
import { designPath } from "./design-harness";

/** A path under the fixture project's root. */
export function projectPath(...parts: string[]): string {
  return path.join(path.dirname(designPath("")), ...parts);
}

/** Writes `mockups/<name>/spec.json`, so the mockup exists, naming the design system it uses when `design` is given. */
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

/** Every file under `folder` of the fixture project, by path relative to it, with its bytes as text. */
export function folderSnapshot(...parts: string[]): Map<string, string> {
  const directory = projectPath(...parts);
  if (!fs.existsSync(directory)) return new Map();
  const snapshot = new Map<string, string>();
  const entries = fs
    .readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile());
  for (const entry of entries) {
    const filePath = path.join(entry.parentPath, entry.name);
    snapshot.set(
      path.relative(directory, filePath),
      fs.readFileSync(filePath).toString("base64"),
    );
  }
  return snapshot;
}
