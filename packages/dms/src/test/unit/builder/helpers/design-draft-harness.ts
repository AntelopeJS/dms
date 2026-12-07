import fs from "node:fs";
import os from "node:os";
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

/** Makes mockup `shop`'s draft a link to `target`. */
export function linkDraftTo(target: string): void {
  fs.symlinkSync(target, draftPath());
}

/** Makes mockup `name` a link to a mockup folder outside the project, and answers that folder. */
export function linkMockupOutside(name: string): string {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "dms-outside-mockup-"));
  fs.writeFileSync(path.join(outside, "spec.json"), "{}\n");
  fs.symlinkSync(outside, projectPath("mockups", name));
  return outside;
}

export function folderNames(directory: string): string[] {
  return fs.existsSync(directory) ? fs.readdirSync(directory).sort() : [];
}

/** Puts a file where the undo of an apply would go, so writing it fails. */
export function blockUndo(): void {
  fs.mkdirSync(projectPath(".antelope"), { recursive: true });
  fs.writeFileSync(projectPath(".antelope", "design-drafts"), "");
}

/** Makes `.antelope/design-drafts` of the project a link to a folder outside it, and answers that folder. */
export function linkUndoOutside(): string {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "dms-outside-undo-"));
  fs.mkdirSync(projectPath(".antelope"), { recursive: true });
  fs.symlinkSync(outside, projectPath(".antelope", "design-drafts"));
  return outside;
}
