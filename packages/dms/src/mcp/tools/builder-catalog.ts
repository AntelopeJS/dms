import {
  type BlockCatalog,
  type BlockTypeDescriptor,
  type DataTypeDescriptor,
  GetCatalog,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import {
  atomsOf,
  type DefinitionRead,
  readDefinitionFile,
  readDefinitions,
} from "../../utils/named-compositions";
import { resolveProjectRoot } from "../../config";
import { defineTool, textResult } from "../tool";
import { withEscalationNote } from "./builder-shared";

const DETAIL_HINT =
  'This is the index. Call builder_catalog again with `blocks: ["<type>", …]`, `dataTypes: ["<id>", …]` and/or `components: ["<name>", …]` for the full config schema or contract of the entries you will use.';

const CATALOG_NAMES = z.array(z.string()).optional();

const CatalogSelectionSchema = z.object({
  blocks: CATALOG_NAMES.describe(
    "Block types (e.g. `TableView`, `Grid`) whose full config schema to return.",
  ),
  dataTypes: CATALOG_NAMES.describe(
    "DataType ids (e.g. `select`, `relation`) whose full config schema to return.",
  ),
  components: CATALOG_NAMES.describe(
    "Reusable components of the project (e.g. `loyalty-banner`) whose contract to return.",
  ),
});

type CatalogSelection = z.infer<typeof CatalogSelectionSchema>;

function blockIndex(block: BlockTypeDescriptor) {
  return {
    type: block.type,
    description: block.description ?? block.label ?? "",
    group: block.group,
    container: block.container,
    controllerArg: block.controllerArg === true ? true : undefined,
  };
}

function dataTypeIndex(dataType: DataTypeDescriptor) {
  return {
    id: dataType.id,
    description: dataType.description,
    configKeys: Object.keys(dataType.config),
  };
}

/** The project's reusable components: the named compositions of `design/components/`, by name. */
type Components = ReadonlyMap<string, DefinitionRead>;

function componentIndex([name, read]: [string, DefinitionRead]) {
  if (!read.ok) return { name, invalid: read.reason };
  const { description, props } = read.definition;
  return { name, description, props: Object.keys(props ?? {}) };
}

/**
 * A reusable component's contract: the props an instance gives, with the
 * value each takes when it gives none, the registry atoms it draws, and the
 * block that places an instance.
 */
function componentContract([name, read]: [string, DefinitionRead]) {
  const file = `design/components/${name}.json`;
  if (!read.ok) return { name, file, invalid: read.reason };
  const { description, props } = read.definition;
  return {
    name,
    file,
    description,
    props: props ?? {},
    atoms: atomsOf(read.definition),
    instance: { type: "Composition", options: { uses: name } },
  };
}

function catalogIndex(catalog: BlockCatalog, components: Components) {
  return {
    blocks: catalog.blocks.map(blockIndex),
    dataTypes: catalog.dataTypes.map(dataTypeIndex),
    components: [...components]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(componentIndex),
    reservedFieldNames: catalog.reservedFieldNames,
    generatedAt: catalog.generatedAt,
    detail: DETAIL_HINT,
  };
}

function pick<Entry>(
  entries: Entry[],
  names: string[] | undefined,
  nameOf: (entry: Entry) => string,
) {
  const wanted = names ?? [];
  const selected = entries.filter((entry) => wanted.includes(nameOf(entry)));
  const found = new Set(selected.map(nameOf));
  return { selected, unknown: wanted.filter((name) => !found.has(name)) };
}

function catalogDetail(
  catalog: BlockCatalog,
  components: Components,
  selection: CatalogSelection,
) {
  const blocks = pick(catalog.blocks, selection.blocks, (block) => block.type);
  const dataTypes = pick(
    catalog.dataTypes,
    selection.dataTypes,
    (dataType) => dataType.id,
  );
  const picked = pick([...components], selection.components, ([name]) => name);
  return {
    blocks: selection.blocks === undefined ? undefined : blocks.selected,
    unknownBlocks: blocks.unknown.length > 0 ? blocks.unknown : undefined,
    dataTypes:
      selection.dataTypes === undefined ? undefined : dataTypes.selected,
    unknownDataTypes:
      dataTypes.unknown.length > 0 ? dataTypes.unknown : undefined,
    components:
      selection.components === undefined
        ? undefined
        : picked.selected.map(componentContract),
    unknownComponents: picked.unknown.length > 0 ? picked.unknown : undefined,
  };
}

/**
 * The reusable components a call answers about: every one for the index,
 * only the ones it names for a detail call, which reads no other file.
 */
async function componentsOf(selection: CatalogSelection): Promise<Components> {
  const projectRoot = resolveProjectRoot();
  if (!hasSelection(selection)) return readDefinitions(projectRoot);
  const reads = await Promise.all(
    (selection.components ?? []).map(
      async (name) =>
        [name, await readDefinitionFile(projectRoot, name)] as const,
    ),
  );
  return new Map(reads.flatMap(([name, read]) => (read ? [[name, read]] : [])));
}

function hasSelection(selection: CatalogSelection): boolean {
  return (
    (selection.blocks?.length ?? 0) > 0 ||
    (selection.dataTypes?.length ?? 0) > 0 ||
    (selection.components?.length ?? 0) > 0
  );
}

export const builderCatalogTool = defineTool({
  name: "builder_catalog",
  title: "Builder catalog",
  description: withEscalationNote(
    'The block types, DataTypes and reusable components the page builder can emit. Without arguments it returns a compact index: each block type with a one-line description, its group, whether it is a `container` and whether it binds a resource (`controllerArg`); each DataType id with its config keys; each reusable component of the project (a named composition, `design/components/<name>.json`) with its description and prop names, or `invalid` with why its file does not read; and `reservedFieldNames`. Then pass `blocks`, `dataTypes` and/or `components` with the names you will use to get their full config schemas — always do so before adding or configuring a block of that type. A component\'s contract gives its `props` (each with its `default` and `description`), the registry `atoms` it draws, and the `instance` that places it: a `Composition` block with `{ uses: "<name>", props: {…} }`, giving only props it declares. For a config field whose schema is marked `x-dataType` (e.g. a Form field\'s `type`), pass a DataType value `{ $dataType: "<id>", config: {…} }` using an id and config from this catalog\'s `dataTypes` — never a raw `$expr`.',
  ),
  effect: "read",
  input: CatalogSelectionSchema,
  async run(selection) {
    const [catalog, components] = await Promise.all([
      GetCatalog(),
      componentsOf(selection),
    ]);
    const answer = hasSelection(selection)
      ? catalogDetail(catalog, components, selection)
      : catalogIndex(catalog, components);
    return textResult(JSON.stringify(answer));
  },
});
