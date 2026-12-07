import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import type { DecoratorTarget } from "@antelopejs/interface-core/decorators";
import { DataAPIMeta, Foreign } from "@antelopejs/interface-data-api/metadata";
import { decoratedClass } from "../../../utils/internal/decorated-class";

/**
 * A copy of `meta` whose `@Joined` fields name their schema as `sourceSchemaName`
 * sees it: none when the joined table lives there, so it resolves on the
 * relation's own database instance. `meta` itself stays as its controller
 * declared it.
 */
function joinedFromSource(
  meta: DataAPIMeta,
  sourceSchemaName: string | undefined,
): DataAPIMeta {
  const view = new DataAPIMeta(meta.target);
  for (const [name, field] of Object.entries(meta.fields)) {
    if (!field.joined) {
      view.fields[name] = field;
      continue;
    }
    const schemaName = field.joined.schemaName ?? meta.schemaName;
    view.fields[name] = {
      ...field,
      joined: {
        ...field.joined,
        schemaName: schemaName === sourceSchemaName ? undefined : schemaName,
      },
    };
  }
  return view;
}

/**
 * Declares the decorated field a foreign key to `controller`'s table, which
 * resolves to the row `controller` selects, its `@Joined` fields included.
 *
 * @internal
 */
export function decorateRelation(
  controller: ControllerClass,
  { index, multiple }: { index?: string; multiple?: boolean },
  target: DecoratorTarget,
  key: PropertyKey,
  descriptor: PropertyDescriptor,
): void {
  const meta = GetMetadata(controller, DataAPIMeta);
  const source = GetMetadata(decoratedClass(target), DataAPIMeta);
  Foreign(
    meta.tableName,
    index,
    multiple,
    Array.from(meta.pluck.select?.keys() ?? []),
    meta.schemaName,
    joinedFromSource(meta, source.schemaName),
  )(target, key, descriptor);
}
