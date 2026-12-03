import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { designPath } from "./design-harness";

/** A path under the fixture project's root. */
export function projectPath(...parts: string[]): string {
  return path.join(path.dirname(designPath("")), ...parts);
}

/** A path in the draft of mockup `shop`. */
export function draftPath(...parts: string[]): string {
  return projectPath("mockups", "shop", "design-draft", ...parts);
}

/** Writes `mockups/<name>/spec.json`, so the mockup exists. */
export function createMockup(name: string): void {
  fs.mkdirSync(projectPath("mockups", name), { recursive: true });
  fs.writeFileSync(
    projectPath("mockups", name, "spec.json"),
    `${JSON.stringify({ version: 1, title: name, pages: [] })}\n`,
  );
}

export function draftFileNames(...parts: string[]): string[] {
  const directory = draftPath(...parts);
  return fs.existsSync(directory) ? fs.readdirSync(directory).sort() : [];
}

export function hasDraft(): boolean {
  return fs.existsSync(draftPath());
}

const settingsSchema = z.record(z.string(), z.string());

export function readMockupsSettings(): z.infer<typeof settingsSchema> {
  return settingsSchema.parse(
    JSON.parse(
      fs.readFileSync(projectPath("mockups", "settings.json"), "utf8"),
    ),
  );
}
