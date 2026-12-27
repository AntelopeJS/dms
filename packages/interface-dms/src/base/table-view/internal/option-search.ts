/** @internal @packageDocumentation */

/** What a table view serves of its search. */
export interface TableViewSearchSerialized {
  /** Whether the controller declares `@Searchable` fields to search in. */
  searchable: boolean;
  /** `false` when the search matches a field the model hides from AI. */
  searchableByAi?: false;
}
