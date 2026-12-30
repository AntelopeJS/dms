import type {
  ColumnGroupSpec,
  ColumnGroupsPatch,
  MutationOpts,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import type { ClassDeclaration, Decorator } from "ts-morph";
import {
  COLUMN_GROUP,
  columnGroupId,
  columnGroupSchema,
} from "./column-groups";
import { ensureNamedImport } from "./emit";
import { commit, invalidConfig } from "./ops";
import { pruningOrphans } from "./options-patch";
import { TABLE_VIEW_MODULE } from "./resource-emit";
import { openResourceForWrite } from "./resource-ops";
import { createImportCollector, serializeValue } from "./value";
import { Transaction } from "./writable";

/** Every `@ColumnGroup` of the controller with the id `id`, readable or not. */
function decoratorsOf(apiClass: ClassDeclaration, id: string): Decorator[] {
  return apiClass
    .getDecorators()
    .filter((decorator) => columnGroupId(decorator) === id);
}

function configText(config: ColumnGroupSpec): string {
  return serializeValue({ ...config }, createImportCollector().ctx);
}

/** Writes a group's config into the decorator that declares it, keeping its name and id as written. */
function replaceConfig(decorator: Decorator, config: ColumnGroupSpec): void {
  const callee = decorator.getCallExpression()?.getExpression().getText();
  const id = decorator.getArguments()[0]?.getText();
  decorator.replaceWithText(`@${callee}(${id}, ${configText(config)})`);
}

/** Why a patch of groups cannot be written: an empty id, or a config `@ColumnGroup` does not take. */
function groupsRefusal(groups: ColumnGroupsPatch): string | undefined {
  for (const [id, config] of Object.entries(groups)) {
    if (id.trim() === "") {
      return "a column group's id is not empty";
    }
    const parsed =
      config === null ? undefined : columnGroupSchema.safeParse(config);
    if (parsed && !parsed.success) {
      const issues = parsed.error.issues.map(
        (issue) => `${[id, ...issue.path].join(".")}: ${issue.message}`,
      );
      return `the column group refuses its config: ${issues.join("; ")}`;
    }
  }
  return undefined;
}

/**
 * Write or remove the `@ColumnGroup` decorators of a resource's controller:
 * a group sent replaces the one of its id, or is added after the class's
 * other decorators; `null` removes it. Typechecked like every other write.
 */
export function configureColumnGroups(
  ref: string,
  groups: ColumnGroupsPatch,
  opts?: MutationOpts,
): OpResult {
  const checked = openResourceForWrite(ref, opts);
  if ("ok" in checked) {
    return checked;
  }
  const { opened } = checked;
  const refusal = groupsRefusal(groups);
  if (refusal) {
    return invalidConfig(refusal);
  }
  const { dataApiClass, dataApiFile } = opened;
  const transaction = new Transaction(opened.project);
  transaction.track(dataApiFile);
  pruningOrphans(dataApiFile, () => {
    for (const [id, config] of Object.entries(groups)) {
      const [first, ...others] = decoratorsOf(dataApiClass, id);
      for (const extra of others) {
        extra.remove();
      }
      if (config === null) {
        first?.remove();
        continue;
      }
      if (first) {
        replaceConfig(first, config);
        continue;
      }
      dataApiClass.addDecorator({
        name: COLUMN_GROUP,
        arguments: [JSON.stringify(id), configText(config)],
      });
      ensureNamedImport(dataApiFile, COLUMN_GROUP, TABLE_VIEW_MODULE);
    }
  });
  return commit(transaction, undefined);
}
