import { ROLES, type Role } from "../axes";
import type { ColorValue } from "../color";
import { isKeywordFamily } from "../css-values";
import { toOklch } from "../oklch";
import { generatePalette, type PaletteStep } from "../palette";
import type { TypedValue } from "../token-values";
import {
  CONTEXT_FALLBACKS,
  IMPORT_CONTEXTS,
  type ImportContext,
  type ImportProposal,
  type ImportRow,
  type LeftoverKind,
  MAX_DEPTH,
} from "./proposal";

/** What would look wrong once a proposal is applied. */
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
  "dark",
  "light-increased",
  "dark-increased",
];

class Rows {
  readonly #rows: ReadonlyMap<string, ImportRow>;

  constructor(rows: readonly ImportRow[]) {
    this.#rows = new Map(rows.map((row) => [row.id, row]));
  }

  literal(
    id: string,
    context: ImportContext,
    hops = 0,
  ): TypedValue | undefined {
    const row = this.#rows.get(id);
    if (row === undefined || hops > MAX_DEPTH) return undefined;
    for (const fallback of CONTEXT_FALLBACKS[context]) {
      const value = row.values[fallback];
      if (value === undefined) continue;
      return value.kind === "alias"
        ? this.literal(value.row, context, hops + 1)
        : value.value;
    }
    return undefined;
  }

  color(id: string, context: ImportContext): ColorValue | undefined {
    const value = this.literal(id, context);
    return value?.type === "color" ? value.value : undefined;
  }

  asksForFont(id: string): boolean {
    return IMPORT_CONTEXTS.some((context) => {
      const value = this.literal(id, context);
      return (
        value?.type === "fontFamily" &&
        value.value.slice(0, 1).some((family) => !isKeywordFamily(family))
      );
    });
  }

  seed(id: string): ColorValue | undefined {
    return SEED_CONTEXTS.map((context) => this.color(id, context)).find(
      (color) => color !== undefined,
    );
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
    if (rows.asksForFont(row.id)) return [{ kind: "font-files", row: row.id }];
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
 * before applying it: primary left to the DMS, no dark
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
