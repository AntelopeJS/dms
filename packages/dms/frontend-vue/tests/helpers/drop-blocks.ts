import type { MockupBlockType } from "../../layers/dms-ui/app/entries/utils/mockupCatalog";

/** Minimal block type entry for drop-target tests. */
export function dropBlock(
  type: string,
  extra: Partial<MockupBlockType> = {},
): MockupBlockType {
  return {
    type,
    componentName: type,
    meta: { name: type },
    config: {},
    defaults: {},
    ...extra,
  };
}
