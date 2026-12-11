import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock } from "node:test";
import { type MockupName, parseMockupName } from "../../mockup";

export function nameOf(raw: string): MockupName {
  const name = parseMockupName(raw);
  if (!name) throw new Error(`${raw} is a valid mockup name`);
  return name;
}

export const DESK = nameOf("desk");

export function page(id: string, title: string, revenue = "Revenue") {
  return {
    id,
    title,
    tree: [{ type: "KpiCard", options: { title: revenue } }],
  };
}

export function specOf(...pages: Array<ReturnType<typeof page>>) {
  return { version: 1, pages };
}

export const START = Date.parse("2026-01-01T10:00:00.000Z");

/** A project folder per test, and the `mockups/` directory inside it. */
export function useProject(): () => string {
  let root = "";
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-mockup-history-"));
    await mkdir(join(root, "mockups", "desk"), { recursive: true });
  });
  afterEach(async () => {
    mock.timers.reset();
    await rm(root, { recursive: true, force: true });
  });
  return () => join(root, "mockups");
}

export function at(offsetMs: number): Date {
  return new Date(START + offsetMs);
}
