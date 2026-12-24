import { GetMetadata } from "@antelopejs/interface-core";
import {
  type DecoratorTarget,
  MakePropertyDecorator,
} from "@antelopejs/interface-core/decorators";

import { decoratedClass } from "../utils/internal/decorated-class";

/**
 * The fields a data controller marks with {@link Searchable}. Read it with
 * `GetMetadata(controller, SearchableMeta)`.
 */
export class SearchableMeta {
  public static key = Symbol();

  constructor(public readonly target: DecoratorTarget) {}

  /** The compare mode each searched field is matched with, by field name. */
  public readonly searchableFields: Record<string, string> = {};

  /** A controller derived from this one searches the same fields. */
  public inherit(parent: SearchableMeta): void {
    Object.assign(this.searchableFields, parent.searchableFields);
  }

  /** Records a field, over the compare mode it had. */
  public setSearchableField(key: string, compareMode: string) {
    this.searchableFields[key] = compareMode;
  }

  public getSearchableFields(): Record<string, string> {
    return this.searchableFields;
  }
}

const DEFAULT_COMPARE_MODE = "contains";

/**
 * Marks a data controller property as part of the list route's free-text search.
 * The route keeps a row when any marked field matches the `search` query
 * parameter, which it ignores under 2 characters. `compareMode` says how the
 * field is compared and defaults to `"contains"`.
 *
 * A field need not be `filterable`: without a data-api filter of its own, it is
 * matched with the filter of its `@Column` type.
 *
 * Search fields name database columns, so the property key must be a string:
 * a symbol (or other non-string) key throws a `TypeError` at decoration time.
 */
export const Searchable = MakePropertyDecorator(
  (target, key, compareMode?: string) => {
    const field = String(key);
    if (field !== key) {
      throw new TypeError(
        `@Searchable cannot be applied to the non-string property key ${field} of ${target.constructor.name}: search fields name database columns, which are strings`,
      );
    }
    const searchableMeta = GetMetadata(decoratedClass(target), SearchableMeta);
    searchableMeta.setSearchableField(
      field,
      compareMode ?? DEFAULT_COMPARE_MODE,
    );
  },
);
