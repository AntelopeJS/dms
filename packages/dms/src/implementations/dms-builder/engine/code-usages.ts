import fs from "node:fs/promises";
import path from "node:path";
import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

/** A public atom the Components canvas draws, as the project's Vue code names it. */
export type CodeAtom =
  | "button"
  | "badge"
  | "input"
  | "card"
  | "status"
  | "segmented"
  | "kpi";

/**
 * One instance of a public atom in a `.vue` template of the project's own
 * frontend layer. `variant` is named as the editor names it (`neutral-ghost`,
 * `search`, `success`); a part bound to an expression reads `?`, which only a
 * change to the whole atom reaches.
 */
export interface CodeUsage {
  atom: CodeAtom;
  variant: string;
  /** The file, relative to the project root, with `/` separators. */
  file: string;
  line: number;
}

/** What `GET /api/mockup-design/usages` answers: every instance found, and what the scan left out. */
export interface CodeUsages {
  usages: CodeUsage[];
  /** How many `.vue` files were read. */
  files: number;
  /** Files left unread: over {@link MAX_FILE_BYTES}, or that could not be read. A folder that cannot be read is left out. */
  skipped: number;
  /** Whether the walk stopped at {@link MAX_FILES}. */
  truncated: boolean;
}

export const MAX_FILES = 5000;
export const MAX_FILE_BYTES = 1024 * 1024;

const BOUND = "?";

const SKIPPED_DIRECTORY = /^(?:\.|node_modules$|dist$)/i;

interface AtomRule {
  atom: CodeAtom;
  variant: (read: (name: string) => string | undefined) => string;
}

const roleAndFill = (atom: CodeAtom): AtomRule => ({
  atom,
  variant: (read) =>
    `${read("color") ?? "primary"}-${read("variant") ?? "default"}`,
});

const fixed = (atom: CodeAtom, variant: string): AtomRule => ({
  atom,
  variant: () => variant,
});

const ATOM_TAGS: ReadonlyMap<string, AtomRule> = new Map([
  ["ubutton", roleAndFill("button")],
  ["ubadge", roleAndFill("badge")],
  [
    "uinput",
    {
      atom: "input",
      variant: (read) => {
        const icon = read("icon");
        if (icon === BOUND) return BOUND;
        return icon?.includes("magnifying") ? "search" : "default";
      },
    },
  ],
  ["ucard", fixed("card", "default")],
  ["dmscardpanel", fixed("card", "default")],
  [
    "dmsstatuspill",
    { atom: "status", variant: (read) => read("tone") ?? "neutral" },
  ],
  ["dmssegmentedcontrol", fixed("segmented", "default")],
  ["dmskpicard", fixed("kpi", "default")],
]);

function propReader(element: Element): (name: string) => string | undefined {
  const spread = element.attrs.some((attr) => attr.name === "v-bind");
  return (name) => {
    for (const attr of element.attrs) {
      if (attr.name === name) return attr.value;
      if (attr.name === `:${name}` || attr.name === `v-bind:${name}`)
        return BOUND;
    }
    return spread ? BOUND : undefined;
  };
}

function childrenOf(node: Node): Node[] {
  const children = "childNodes" in node ? [...node.childNodes] : [];
  if ("content" in node) children.push(...node.content.childNodes);
  return children;
}

/** The instances of public atoms in the `<template>` of a Vue file's text. */
export function templateUsages(text: string, file: string): CodeUsage[] {
  const usages: CodeUsage[] = [];
  const top = parseFragment(text, { sourceCodeLocationInfo: true });
  const template = top.childNodes.find(
    (node): node is Element => "tagName" in node && node.tagName === "template",
  );
  const stack: Node[] = template ? childrenOf(template) : [];
  for (let node = stack.pop(); node; node = stack.pop()) {
    stack.push(...childrenOf(node));
    if (!("tagName" in node)) continue;
    const rule = ATOM_TAGS.get(node.tagName.replaceAll("-", ""));
    if (!rule) continue;
    usages.push({
      atom: rule.atom,
      variant: rule.variant(propReader(node)),
      file,
      line: node.sourceCodeLocation?.startLine ?? 0,
    });
  }
  return usages.sort((a, b) => a.line - b.line);
}

interface Parsed {
  mtimeMs: number;
  size: number;
  usages: CodeUsage[];
}

interface Found {
  files: string[];
  truncated: boolean;
}

async function vueFiles(directory: string): Promise<Found> {
  const files: string[] = [];
  const queue = [directory];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const entries = await fs
      .readdir(next, { withFileTypes: true })
      .catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(next, entry.name);
      if (entry.isDirectory() && !SKIPPED_DIRECTORY.test(entry.name))
        queue.push(full);
      else if (entry.isFile() && entry.name.endsWith(".vue")) {
        if (files.length === MAX_FILES) return { files, truncated: true };
        files.push(full);
      }
    }
  }
  return { files, truncated: false };
}

/**
 * Counts the public atoms of the `.vue` files under a directory, and keeps
 * each file's count until the file changes: a scan after an edit reads that
 * file again and no other.
 */
export class CodeUsageScanner {
  private readonly parsed = new Map<string, Parsed>();

  async scan(root: string, directory: string): Promise<CodeUsages> {
    const { files, truncated } = await vueFiles(directory);
    const usages: CodeUsage[] = [];
    let skipped = 0;
    const seen = new Set(files);
    for (const known of this.parsed.keys())
      if (!seen.has(known)) this.parsed.delete(known);
    for (const file of files) {
      const entry = await this.read(root, file);
      if (entry) usages.push(...entry.usages);
      else skipped += 1;
    }
    return { usages, files: files.length - skipped, skipped, truncated };
  }

  private async read(root: string, file: string): Promise<Parsed | undefined> {
    try {
      const stat = await fs.stat(file);
      if (stat.size > MAX_FILE_BYTES) {
        this.parsed.delete(file);
        return undefined;
      }
      const known = this.parsed.get(file);
      if (known?.mtimeMs === stat.mtimeMs && known.size === stat.size)
        return known;
      const relative = path.relative(root, file).split(path.sep).join("/");
      const entry = {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        usages: templateUsages(await fs.readFile(file, "utf8"), relative),
      };
      this.parsed.set(file, entry);
      return entry;
    } catch {
      this.parsed.delete(file);
      return undefined;
    }
  }
}

const scanner = new CodeUsageScanner();

const NO_LAYER: CodeUsages = {
  usages: [],
  files: 0,
  skipped: 0,
  truncated: false,
};

/** The public atoms of the project's own frontend layer; none when the project has no layer. The builder's engine loads on the first call, so a start with the builder off loads none of it. */
export async function projectCodeUsages(): Promise<CodeUsages> {
  const [{ resolveProjectLayer }, { resolveProjectRoot }] = await Promise.all([
    import("./project-layer"),
    import("./project"),
  ]);
  const layer = await resolveProjectLayer();
  if (!layer) return NO_LAYER;
  return scanner.scan(resolveProjectRoot(), layer.sourcePath);
}
