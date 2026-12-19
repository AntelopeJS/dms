import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assertInterfaceCopies,
  expected,
  typesOf,
} from "./interface-copies.mjs";

const SOURCE = `/**
 * A block.
 *
 * @packageDocumentation
 */
import { z } from "zod";
import type { Tone } from "./types/tone";
import type { Gate, Unused } from "./gate";
import type { Props } from "./props";
import { SIZES, type Size } from "./sizes";

export * from "./sizes";

/** The views. */
export const VIEWS = ["day", "week"] as const;

/** A view. */
export type View = (typeof VIEWS)[number];

interface Base {
  tone?: Tone;
  size?: Size;
}

/** An event. */
export interface Event extends Base {
  view: View;
}

/** Declared by a page. */
export interface Page extends Props, Gate {
  view: View;
}

export const LIMIT = 3;

export const Schema = z.string();

export function Block(): Event {
  return { view: "day" };
}

export class Builder {}
`;

const kept = typesOf(SOURCE, ["Page"]);

assert.deepEqual(
  [...kept.matchAll(/^(?:export )?(?:const|type|interface) (\w+)/gm)].map(
    (match) => match[1],
  ),
  ["VIEWS", "View", "Base", "Event"],
  "The copy keeps the interfaces, the type aliases and the exported as const arrays, and drops the omitted interface and every runtime declaration",
);
assert.ok(
  kept.includes("/** The views. */") && kept.includes("/** An event. */"),
  "The copy keeps the TSDoc of what it keeps",
);
assert.ok(
  kept.includes('import type { Tone } from "./types/tone";') &&
    !kept.includes("zod") &&
    !kept.includes("Gate") &&
    !kept.includes("Props"),
  "The copy keeps the import type of a name it uses, and drops a value import and the names of what it dropped",
);
assert.ok(
  kept.includes('import type { Size } from "./sizes";') &&
    !kept.includes("SIZES") &&
    kept.includes('export * from "./sizes";'),
  "The copy keeps the type a value import brings, and the export * of a sibling",
);
assert.ok(
  kept.startsWith("/**\n * A block.") && kept.includes("@packageDocumentation"),
  "The copy keeps the package doc",
);

const base = mkdtempSync(join(tmpdir(), "interface-copies-"));
const app = join(base, "app");
mkdirSync(join(app, "types"), { recursive: true });
writeFileSync(join(base, "block.ts"), SOURCE);
const entry = {
  source: "block.ts",
  copy: "types/block.generated.ts",
  typesOnly: { omit: ["Page"] },
  replace: [['from "./types/tone"', 'from "#dms-core/app/types/tone"']],
};
const directories = { base, app };
const copy = join(app, entry.copy);
try {
  assert.throws(
    () => assertInterfaceCopies([entry], directories),
    /out of date/,
    "A missing copy fails the check",
  );
  writeFileSync(copy, expected(entry, base));
  assertInterfaceCopies([entry], directories);
  writeFileSync(
    join(base, "block.ts"),
    SOURCE.replace('["day", "week"]', '["day", "week", "month"]'),
  );
  assert.throws(
    () => assertInterfaceCopies([entry], directories),
    /out of date/,
    "A copy that kept the old source fails the check",
  );
  writeFileSync(join(base, "block.ts"), SOURCE);
  writeFileSync(copy, expected(entry, base) + "\n// edited by hand\n");
  assert.throws(
    () => assertInterfaceCopies([entry], directories),
    /out of date/,
    "A copy edited by hand fails the check",
  );
} finally {
  rmSync(base, { recursive: true, force: true });
}
