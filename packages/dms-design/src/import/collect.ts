import { cssValue } from "../css-values";
import type { TokenType, TypedValue } from "../token-values";
import {
  CONTEXT_FALLBACKS,
  type ImportContext,
  type ImportLeftover,
  type ImportRow,
  type ImportTarget,
  type ImportValue,
  type LeftoverKind,
  targetPath,
} from "./proposal";

/** Where a row goes and how sure the import is. */
export interface Placement {
  readonly target: ImportTarget | undefined;
  readonly confidence: number;
  readonly note?: string;
}

/** The rows of an import and the values it left out. */
export interface Collected {
  readonly rows: ImportRow[];
  readonly leftovers: ImportLeftover[];
}

interface Draft {
  type: TokenType | undefined;
  readonly values: Map<ImportContext, ImportValue>;
  readonly notes: Set<string>;
  readonly modes: Map<ImportContext, string | undefined>;
}

/**
 * Gathers the values an importer reads into rows, one per source name with a
 * value per context, and the values it cannot read into leftovers. Aliases
 * are checked once every row is known.
 */
export class Collector {
  readonly #drafts = new Map<string, Draft>();
  readonly #leftovers: ImportLeftover[] = [];

  has(id: string): boolean {
    return this.#drafts.has(id);
  }

  literal(
    id: string,
    context: ImportContext,
    value: TypedValue,
    mode: string | undefined,
    note?: string,
  ): void {
    const draft = this.draft(id);
    if (draft.type !== undefined && draft.type !== value.type) {
      this.skip(
        id,
        mode,
        "invalid",
        `holds a ${value.type} where its other modes hold a ${draft.type}`,
      );
      return;
    }
    draft.type = value.type;
    draft.values.set(context, { kind: "literal", value, css: cssValue(value) });
    draft.modes.set(context, mode);
    if (note !== undefined) draft.notes.add(note);
  }

  alias(
    id: string,
    context: ImportContext,
    row: string,
    mode: string | undefined,
  ): void {
    const draft = this.draft(id);
    draft.values.set(context, { kind: "alias", row });
    draft.modes.set(context, mode);
  }

  skip(
    source: string,
    mode: string | undefined,
    kind: LeftoverKind,
    reason: string,
  ): void {
    this.#leftovers.push({ source, mode, kind, reason });
  }

  rows(place: (id: string, type: TokenType) => Placement): Collected {
    this.checkAliases();
    const placed: [string, Draft, TokenType, Placement][] = [];
    const best = new Map<string, number>();
    for (const [id, draft] of this.#drafts) {
      const type = draft.type;
      if (type === undefined || draft.values.size === 0) continue;
      const placement = place(id, type);
      placed.push([id, draft, type, placement]);
      const path = placement.target && targetPath(placement.target);
      const index = placed.length - 1;
      const current = path === undefined ? undefined : best.get(path);
      const winner = current === undefined ? undefined : placed[current]?.[3];
      if (
        path !== undefined &&
        (winner === undefined || winner.confidence < placement.confidence)
      )
        best.set(path, index);
    }
    const rows = placed.map(
      ([id, draft, type, placement], index): ImportRow => {
        const path = placement.target && targetPath(placement.target);
        const winner = path === undefined ? index : best.get(path);
        const kept = winner === index;
        if (placement.note !== undefined) draft.notes.add(placement.note);
        if (!kept && path !== undefined)
          draft.notes.add(
            `${path} comes from ${placed[winner ?? index]?.[0] ?? id}`,
          );
        return {
          id,
          type,
          values: Object.fromEntries(draft.values),
          target: kept ? placement.target : undefined,
          confidence:
            kept && placement.target !== undefined ? placement.confidence : 0,
          notes: [...draft.notes],
        };
      },
    );
    return { rows, leftovers: this.#leftovers };
  }

  private draft(id: string): Draft {
    const existing = this.#drafts.get(id);
    if (existing !== undefined) return existing;
    const draft: Draft = {
      type: undefined,
      values: new Map(),
      notes: new Set(),
      modes: new Map(),
    };
    this.#drafts.set(id, draft);
    return draft;
  }

  private literalType(
    id: string,
    context: ImportContext,
    seen: ReadonlySet<string>,
  ): TokenType | undefined {
    const draft = this.#drafts.get(id);
    if (draft === undefined || seen.has(id)) return undefined;
    for (const fallback of CONTEXT_FALLBACKS[context]) {
      const value = draft.values.get(fallback);
      if (value === undefined) continue;
      return value.kind === "literal"
        ? value.value.type
        : this.literalType(value.row, context, new Set([...seen, id]));
    }
    if (context !== "base") return undefined;
    const light = this.literalType(id, "light", seen);
    return light !== undefined && light === this.literalType(id, "dark", seen)
      ? light
      : undefined;
  }

  private checkAliases(): void {
    let changed = true;
    while (changed) {
      changed = false;
      for (const [id, draft] of this.#drafts) {
        for (const [context, value] of draft.values) {
          if (value.kind !== "alias") continue;
          const type = this.literalType(id, context, new Set());
          if (type !== undefined && (draft.type ?? type) === type) {
            draft.type = type;
            continue;
          }
          draft.values.delete(context);
          changed = true;
          this.skip(
            id,
            draft.modes.get(context),
            "reference",
            type === undefined
              ? `{${value.row}} has no value here: it is not in the import, or it loops`
              : `{${value.row}} is a ${type} where a ${draft.type ?? "value"} is expected`,
          );
        }
      }
    }
  }
}
