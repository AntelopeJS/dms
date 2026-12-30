import type { MockupBuiltRelation } from "../../layers/dms-ui/app/entries/utils/mockupBuilt";

/** How a page stands against the built page it copies at `ref`, in sync unless `overrides` says otherwise. */
export function copyOf(
  ref = "/",
  overrides: Partial<MockupBuiltRelation> = {},
): MockupBuiltRelation {
  return {
    kind: "copy",
    ref,
    recorded: "v1",
    current: "v1",
    builtChanged: false,
    editedLocally: false,
    localBlocks: [],
    ...overrides,
  };
}
