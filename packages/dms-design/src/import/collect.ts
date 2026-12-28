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
  MAX_DEPTH,
  targetPath,
} from "./proposal";

export interface Placement {
  readonly target: ImportTarget | undefined;
  readonly confidence: number;
  readonly note?: string;
}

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
    this.keep(id, context, mode, {
      kind: "literal",
      value,
      css: cssValue(value),
    });
    if (note !== undefined) draft.notes.add(note);
  }

  alias(
    id: string,
    context: ImportContext,
    row: string,
    mode: string | undefined,
  ): void {
    this.keep(id, context, mode, { kind: "alias", row });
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
    const placed = [...this.#drafts].flatMap(([id, draft]) =>
      draft.type === undefined || draft.values.size === 0
        ? []
        : [{ id, draft, type: draft.type, placement: place(id, draft.type) }],
    );
    const owners = new Map<string, (typeof placed)[number]>();
    for (const each of placed) {
      const { target, confidence } = each.placement;
      if (target === undefined) continue;
      const owner = owners.get(targetPath(target));
      if (owner === undefined || owner.placement.confidence < confidence)
        owners.set(targetPath(target), each);
    }
    const rows = placed.map(({ id, draft, type, placement }): ImportRow => {
      const path =
        placement.target === undefined
          ? undefined
          : targetPath(placement.target);
      const owner = path === undefined ? undefined : owners.get(path);
      const kept = owner?.id === id;
      if (placement.note !== undefined) draft.notes.add(placement.note);
      if (owner !== undefined && !kept)
        draft.notes.add(`${path ?? ""} comes from ${owner.id}`);
      return {
        id,
        type,
        values: Object.fromEntries(draft.values),
        target: kept ? placement.target : undefined,
        confidence: kept ? placement.confidence : 0,
        notes: [...draft.notes],
      };
    });
    return { rows, leftovers: this.#leftovers };
  }

  private keep(
    id: string,
    context: ImportContext,
    mode: string | undefined,
    value: ImportValue,
  ): void {
    const { values, modes } = this.draft(id);
    const replaced = modes.get(context);
    if (values.has(context) && replaced !== undefined && mode !== undefined)
      this.skip(
        id,
        replaced,
        "invalid",
        `${mode} gives the same token a value, which the import keeps`,
      );
    values.set(context, value);
    modes.set(context, mode);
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
    hops: number,
  ): TokenType | undefined {
    const draft = this.#drafts.get(id);
    if (draft === undefined || hops > MAX_DEPTH) return undefined;
    for (const fallback of CONTEXT_FALLBACKS[context]) {
      const value = draft.values.get(fallback);
      if (value === undefined) continue;
      return value.kind === "literal"
        ? value.value.type
        : this.literalType(value.row, context, hops + 1);
    }
    if (context !== "base") return undefined;
    const light = this.literalType(id, "light", hops);
    return light !== undefined && light === this.literalType(id, "dark", hops)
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
          const type = this.literalType(id, context, 0);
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
              ? `{${value.row}} has no value here: it is not in the import, it loops, or it passes through more than ${MAX_DEPTH} aliases`
              : `{${value.row}} is a ${type} where a ${draft.type ?? "value"} is expected`,
          );
        }
      }
    }
  }
}
