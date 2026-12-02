import { ROLES, type Role } from "../axes";
import type { ColorValue } from "../color";
import { toOklch } from "../oklch";
import { generatePalette, type PaletteStep } from "../palette";
import { FALLBACK_NOTE } from "./css-text";
import {
  CONTEXT_FALLBACKS,
  IMPORT_CONTEXTS,
  type ImportContext,
  type ImportProposal,
  type ImportRow,
  type LeftoverKind,
} from "./proposal";

/** What would look wrong once a proposal is applied, from the V10 visual control. */
export type ImportWarning =
  | { readonly kind: "no-primary" }
  | { readonly kind: "no-dark" }
  | {
      readonly kind: "role-near-white";
      readonly role: Role;
      readonly row: string;
    }
  | {
      readonly kind: "role-near-black";
      readonly role: Role;
      readonly row: string;
      readonly anchor: PaletteStep;
    }
  | {
      readonly kind: "translucent";
      readonly row: string;
      readonly path: string;
    }
  | { readonly kind: "font-files"; readonly row: string };

/** How many values of the source an applied proposal places on each tier, and how many it leaves out. */
export interface ImportSummary {
  /** Every value of the source: in the rows, one per context, and in the leftovers. */
  readonly values: number;
  readonly palette: number;
  /** The values that set a role, one per role given one color. */
  readonly role: number;
  readonly token: number;
  /** The values no target and no role takes, listed in the rows for the person to map. */
  readonly unmapped: number;
  readonly leftovers: Readonly<Record<LeftoverKind, number>>;
}

const SEED_CONTEXTS: readonly ImportContext[] = [
  "light",
  "base",
  "dark",
  "light-increased",
  "dark-increased",
];

class Rows {
  readonly #rows: ReadonlyMap<string, ImportRow>;

  constructor(rows: readonly ImportRow[]) {
    this.#rows = new Map(rows.map((row) => [row.id, row]));
  }

  color(
    id: string,
    context: ImportContext,
    seen = new Set<string>(),
  ): ColorValue | undefined {
    const row = this.#rows.get(id);
    if (row === undefined || seen.has(id)) return undefined;
    seen.add(id);
    for (const fallback of CONTEXT_FALLBACKS[context]) {
      const value = row.values[fallback];
      if (value === undefined) continue;
      if (value.kind === "alias") return this.color(value.row, context, seen);
      return value.value.type === "color" ? value.value.value : undefined;
    }
    return undefined;
  }

  seed(id: string): ColorValue | undefined {
    const row = this.#rows.get(id);
    const context = SEED_CONTEXTS.find(
      (each) => row?.values[each] !== undefined,
    );
    return context === undefined ? undefined : this.color(id, context);
  }
}

function roleWarnings(proposal: ImportProposal, rows: Rows): ImportWarning[] {
  return ROLES.flatMap((role): ImportWarning[] => {
    const source = proposal.roles[role];
    const seed = source?.kind === "color" ? rows.seed(source.row) : undefined;
    if (source?.kind !== "color" || seed === undefined) return [];
    const { l } = toOklch(seed);
    if (l > 0.9) return [{ kind: "role-near-white", role, row: source.row }];
    return l < 0.25
      ? [
          {
            kind: "role-near-black",
            role,
            row: source.row,
            anchor: generatePalette(seed).anchor,
          },
        ]
      : [];
  });
}

function rowWarnings(proposal: ImportProposal, rows: Rows): ImportWarning[] {
  return proposal.rows.flatMap((row): ImportWarning[] => {
    const target = row.target;
    if (target?.kind !== "token") return [];
    if (row.notes.includes(FALLBACK_NOTE))
      return [{ kind: "font-files", row: row.id }];
    const translucent =
      row.type === "color" &&
      target.path.startsWith("ui.text") &&
      IMPORT_CONTEXTS.some(
        (context) => (rows.color(row.id, context)?.alpha ?? 1) < 1,
      );
    return translucent
      ? [{ kind: "translucent", row: row.id, path: target.path }]
      : [];
  });
}

/**
 * The warnings of an import proposal as it stands, for the person to judge
 * before applying it (V10 visual control): primary left to the DMS, no dark
 * values, a role whose color is almost white (a background, not an accent)
 * or almost black (its palette anchors on a dark step), a translucent text
 * color, whose contrast depends on what lies under it, and a font that
 * arrives without its files.
 * Compute it again after each change of targets or roles.
 */
export function reviewImport(proposal: ImportProposal): ImportWarning[] {
  const rows = new Rows(proposal.rows);
  const warnings: ImportWarning[] = [];
  if (proposal.roles.primary === undefined)
    warnings.push({ kind: "no-primary" });
  const colors = proposal.rows.filter((row) => row.type === "color");
  if (
    colors.length > 0 &&
    colors.every(
      (row) =>
        row.values.dark === undefined &&
        row.values["dark-increased"] === undefined,
    )
  )
    warnings.push({ kind: "no-dark" });
  return [
    ...warnings,
    ...roleWarnings(proposal, rows),
    ...rowWarnings(proposal, rows),
  ];
}

/**
 * Counts what an import proposal places, tier by tier: a row's values with a
 * palette target on tier 1, the value each role given one color starts from
 * on tier 2, the values a DMS variable pins, the values left for the person
 * to map, and the leftovers by kind.
 */
export function summarizeImport(proposal: ImportProposal): ImportSummary {
  const roleRows = new Set(
    ROLES.flatMap((role) => {
      const source = proposal.roles[role];
      return source?.kind === "color" ? [source.row] : [];
    }),
  );
  const counts = { palette: 0, role: 0, token: 0, unmapped: 0 };
  for (const row of proposal.rows) {
    const values = Object.keys(row.values).length;
    if (row.target !== undefined) counts[row.target.kind] += values;
    else if (roleRows.has(row.id)) {
      counts.role += 1;
      counts.unmapped += values - 1;
    } else counts.unmapped += values;
  }
  const leftovers: Record<LeftoverKind, number> = {
    "not-a-token": 0,
    binding: 0,
    formula: 0,
    unit: 0,
    type: 0,
    invalid: 0,
    reference: 0,
    "no-context": 0,
    "alternative-theme": 0,
  };
  for (const leftover of proposal.leftovers) leftovers[leftover.kind] += 1;
  return {
    values:
      counts.palette +
      counts.role +
      counts.token +
      counts.unmapped +
      proposal.leftovers.length,
    ...counts,
    leftovers,
  };
}
