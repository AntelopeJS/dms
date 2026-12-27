import {
  Node,
  type ObjectLiteralExpression,
  type Project,
  type PropertyAssignment,
  type SourceFile,
  SyntaxKind,
} from "ts-morph";
import { literalString, optionMember } from "./constant-value";
import type { MappingPlan } from "./map-resources-plan";
import type { ResourceRecord } from "./resource-index";
import type { Transaction } from "./writable";

const RELATION_TYPE = "RelationType";
const ID_FIELD = "_id";

function relationConfigs(file: SourceFile): ObjectLiteralExpression[] {
  return file.getDescendantsOfKind(SyntaxKind.NewExpression).flatMap((call) => {
    const config = call.getArguments()[0];
    return call.getExpression().getText().endsWith(RELATION_TYPE) &&
      Node.isObjectLiteralExpression(config)
      ? [config]
      : [];
  });
}

function labelText(property: PropertyAssignment): string | undefined {
  const value = property.getInitializer();
  return literalString(value) ?? value?.getText();
}

/** The options of the relation columns in `file` pointing at `apiName`. */
function pointingConfigs(
  file: SourceFile,
  apiName: string,
): ObjectLiteralExpression[] {
  return relationConfigs(file).filter((config) => {
    const controller = optionMember(config, "dataApiController");
    return (
      Node.isPropertyAssignment(controller) &&
      controller.getInitializer()?.getText() === apiName
    );
  });
}

/** The `keyMapping` objects of the relation columns in `file` pointing at `apiName`. */
function pointingMappings(
  file: SourceFile,
  apiName: string,
): ObjectLiteralExpression[] {
  return pointingConfigs(file, apiName).flatMap((config) => {
    const keyMapping = optionMember(config, "keyMapping");
    const mapping = Node.isPropertyAssignment(keyMapping)
      ? keyMapping.getInitializer()
      : undefined;
    return Node.isObjectLiteralExpression(mapping) ? [mapping] : [];
  });
}

/** Whether a relation column shows its target's rows by a label, not by their key. */
function showsLabel(mapping: ObjectLiteralExpression): boolean {
  const label = optionMember(mapping, "label");
  return !Node.isPropertyAssignment(label) || labelText(label) !== ID_FIELD;
}

/** The labels of the relation columns in `file` pointing at `apiName` that do not read `label` yet. */
function staleLabels(
  file: SourceFile,
  apiName: string,
  label: string,
): PropertyAssignment[] {
  return pointingMappings(file, apiName).flatMap((mapping) => {
    const current = optionMember(mapping, "label");
    return Node.isPropertyAssignment(current) && labelText(current) !== label
      ? [current]
      : [];
  });
}

/** The module's mapped relations outside the batch, with their data-api file. */
function otherFiles(
  project: Project,
  records: Map<string, ResourceRecord>,
  plan: MappingPlan,
): [string, SourceFile][] {
  const batch = new Set(plan.resources.map((resource) => resource.relation));
  return [...records].flatMap(([relation, record]): [string, SourceFile][] => {
    const file = batch.has(relation)
      ? undefined
      : project.getSourceFile(record.dataApiFile);
    return file ? [[relation, file]] : [];
  });
}

/**
 * Why the batch cannot be written, when it takes from a relation what a column of the module's
 * other relations needs: the TableView its rows are picked from, or the label they show.
 */
export function pointedAtRefusal(
  project: Project,
  records: Map<string, ResourceRecord>,
  plan: MappingPlan,
): string | undefined {
  const unserved = plan.resources.filter((resource) => !resource.tableView);
  const unlabelled = plan.resources.filter((resource) => !resource.label);
  for (const [relation, file] of otherFiles(project, records, plan)) {
    const hidden = unserved.find(
      (resource) => pointingConfigs(file, resource.names.apiName).length > 0,
    );
    if (hidden) {
      return `${relation} refers to ${hidden.relation}, which would have no TableView to pick its rows from: map ${relation} again first, with \`relation: null\` on that column`;
    }
    const target = unlabelled.find((resource) =>
      pointingMappings(file, resource.names.apiName).some(showsLabel),
    );
    if (target) {
      return `${relation} refers to ${target.relation}, which would have no label to show`;
    }
  }
  return undefined;
}

/**
 * The module's other mapped relations show the batch's relations by their label: a column
 * pointing at one follows its new label, so it does not keep showing the old one.
 */
export function relabelPointingColumns(
  project: Project,
  transaction: Transaction,
  records: Map<string, ResourceRecord>,
  plan: MappingPlan,
): void {
  const labelled = plan.resources.flatMap((resource) =>
    resource.label
      ? [{ apiName: resource.names.apiName, label: resource.label }]
      : [],
  );
  if (labelled.length === 0) {
    return;
  }
  for (const [, file] of otherFiles(project, records, plan)) {
    const stale = labelled.flatMap(({ apiName, label }) =>
      staleLabels(file, apiName, label).map((property) => ({
        property,
        label,
      })),
    );
    if (stale.length === 0) {
      continue;
    }
    transaction.track(file);
    for (const { property, label } of stale) {
      property.setInitializer(JSON.stringify(label));
    }
  }
}
