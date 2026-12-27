import type { RelationDescription } from "@antelopejs/interface-database-catalog";
import type {
  MappedField,
  MappedResource,
  MapResourcesInput,
  OpWarning,
} from "@antelopejs/interface-dms-builder";
import { mappedRecordsOf } from "./resource-index";

function nameOf(description: RelationDescription): string {
  return `${description.schema}.${description.name}`;
}

/** The relation a column's declared single-column foreign key points at, with the key it uses. */
function declaredTarget(
  description: RelationDescription,
  column: string,
): { relation: string; key: string } | undefined {
  const reference = description.references.find(
    (candidate) =>
      candidate.from.columns.length === 1 &&
      candidate.from.columns[0] === column &&
      candidate.to.columns.length === 1,
  );
  return reference
    ? { relation: reference.to.relation, key: reference.to.columns[0] }
    : undefined;
}

/** The relations outside the batch that the declared foreign keys of its columns point at. */
export function declaredTargetsOutside(
  input: MapResourcesInput,
  descriptions: RelationDescription[],
): string[] {
  const batch = new Set(input.resources.map((resource) => resource.relation));
  const found = new Set<string>();
  for (const resource of input.resources) {
    const description = descriptions.find(
      (candidate) => nameOf(candidate) === resource.relation,
    );
    for (const field of resource.fields) {
      const target =
        description &&
        field.relation === undefined &&
        declaredTarget(description, field.column);
      if (target && !batch.has(target.relation)) {
        found.add(target.relation);
      }
    }
  }
  return [...found];
}

/**
 * Whether a column may show the row it points at by default: the target is in the batch or was
 * mapped before, has a TableView and a single-column key that the foreign key points at.
 */
function canShowTarget(
  input: MapResourcesInput,
  descriptions: RelationDescription[],
  from: RelationDescription,
  target: { relation: string; key: string },
): boolean {
  if (target.relation === nameOf(from)) {
    return false;
  }
  const described = descriptions.find(
    (candidate) => nameOf(candidate) === target.relation,
  );
  if (
    described?.key?.columns.length !== 1 ||
    described.key.columns[0] !== target.key
  ) {
    return false;
  }
  const inBatch = input.resources.find(
    (resource) => resource.relation === target.relation,
  );
  if (inBatch) {
    return inBatch.tableView;
  }
  const record = mappedRecordsOf(input.module).get(target.relation);
  return (
    record !== undefined &&
    (record.routes === undefined || record.routes.length > 0)
  );
}

function resolved(
  input: MapResourcesInput,
  descriptions: RelationDescription[],
  resource: MappedResource,
): MappedField[] {
  const description = descriptions.find(
    (candidate) => nameOf(candidate) === resource.relation,
  );
  return resource.fields.map((field) => {
    if (field.relation === null) {
      return { ...field, relation: undefined };
    }
    if (field.relation !== undefined) {
      return field;
    }
    const target = description && declaredTarget(description, field.column);
    return target && canShowTarget(input, descriptions, description, target)
      ? { ...field, relation: target.relation }
      : field;
  });
}

/** The relations each relation points at through its relation columns. */
type Pointers = Map<string, Set<string>>;

/** What the module's mapped relations outside the batch point at: the controllers theirs import. */
function pointersOutside(input: MapResourcesInput): Pointers {
  const records = [...mappedRecordsOf(input.module)];
  const batch = new Set(input.resources.map((resource) => resource.relation));
  const relationOfFile = new Map(
    records.map(([relation, record]) => [record.dataApiFile, relation]),
  );
  return new Map(
    records
      .filter(([relation]) => !batch.has(relation))
      .map(([relation, record]) => [
        relation,
        new Set(
          record.apiClass
            .getSourceFile()
            .getImportDeclarations()
            .flatMap((declaration) => {
              const file = declaration.getModuleSpecifierSourceFile();
              return relationOfFile.get(file?.getFilePath() ?? "") ?? [];
            }),
        ),
      ]),
  );
}

function reaches(pointers: Pointers, from: string, to: string): boolean {
  const reached = new Set([from]);
  for (const relation of reached) {
    pointers.get(relation)?.forEach((next) => reached.add(next));
  }
  return reached.has(to);
}

interface RelationColumn {
  relation: string;
  column: string;
  target: string;
  sent: boolean;
}

/** The relation columns of the batch onto another relation, the ones the call sends first. */
function relationColumns(
  input: MapResourcesInput,
  chosen: MappedResource[],
): RelationColumn[] {
  const columns = chosen.flatMap(({ relation, fields }, resource) =>
    fields.flatMap(({ column, relation: target }, field) =>
      target && target !== relation
        ? [
            {
              relation,
              column,
              target,
              sent: input.resources[resource].fields[field].relation === target,
            },
          ]
        : [],
    ),
  );
  return [
    ...columns.filter(({ sent }) => sent),
    ...columns.filter(({ sent }) => !sent),
  ];
}

/**
 * The relation columns that would close a circle of relations pointing at each other. Each one's
 * controller imports its target's, and a module cannot load controllers that import each other.
 */
function circleClosing(
  input: MapResourcesInput,
  chosen: MappedResource[],
): RelationColumn[] {
  const pointers = pointersOutside(input);
  return relationColumns(input, chosen).filter(({ relation, target }) => {
    if (reaches(pointers, target, relation)) {
      return true;
    }
    pointers.set(
      relation,
      new Set([...(pointers.get(relation) ?? []), target]),
    );
    return false;
  });
}

/** A batch with its relation columns settled, and a warning for each one written plain. */
interface SettledRelations {
  input: MapResourcesInput;
  warnings: OpWarning[];
}

/**
 * Makes a column a relation column when the database declares it a foreign key onto a relation
 * the batch or the module maps with a TableView, and the call does not say otherwise. A `relation`
 * sent is kept; `null` writes the column plain. A column that would close a circle of relations
 * pointing at each other is written plain, whether sent or declared.
 */
export function withDeclaredRelations(
  input: MapResourcesInput,
  descriptions: RelationDescription[],
): SettledRelations {
  const chosen = input.resources.map((resource) => ({
    ...resource,
    fields: resolved(input, descriptions, resource),
  }));
  const closing = circleClosing(input, chosen);
  return {
    input: {
      ...input,
      resources: chosen.map((resource) => ({
        ...resource,
        fields: resource.fields.map((field) =>
          closing.some(
            ({ relation, column }) =>
              relation === resource.relation && column === field.column,
          )
            ? { ...field, relation: undefined }
            : field,
        ),
      })),
    },
    warnings: closing.map(({ relation, column, target }) => ({
      code: "display_dropped",
      message: `${relation}.${column}: written as its own value, not as a relation column, since ${target} already points at ${relation} and a module cannot load tables that point at each other`,
    })),
  };
}
