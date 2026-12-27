import {
  type DataSourceDefinition,
  RegisterDataSource,
} from "@antelopejs/interface-dms/base/data-sources";

export function declareSource(
  kind: DataSourceDefinition["responseShape"],
  definition: Omit<DataSourceDefinition, "responseShape">,
): void {
  RegisterDataSource({
    ...definition,
    // oxlint-disable-next-line anti-slop/no-shape-in-symbol-names -- DataSourceDefinition.responseShape is the external RegisterDataSource contract.
    responseShape: kind,
  });
}
