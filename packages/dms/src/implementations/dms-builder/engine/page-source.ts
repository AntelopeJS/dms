import type { CreatePageInput } from "@antelopejs/interface-dms-builder";
import { importStatement, pascalCase, relativeModule } from "./emit";
import { identifierFrom } from "./paths";
import { indentationText, resolveProjectRoot } from "./project";
import { type CategoryRecord, DMS_PAGE_MODULE } from "./scan";
import { type EmitContext, serializeValue } from "./value";

const DMS_LAYOUTS_MODULE = "@antelopejs/interface-dms/base/layouts";

/**
 * The source of a new page file. It always names a layout: a page with no
 * layout renders bare, since the DMS has no default to fall back on, so it
 * comes up without the dashboard's sidebar, header or content container.
 * Every hand-written page passes one; a generated one must too.
 */
export function buildPageSource(
  input: CreatePageInput,
  category: CategoryRecord,
  filepath: string,
  ctx: EmitContext,
): string {
  const className = `${identifierFrom(pascalCase(input.name))}Page`;
  const options = [`displayName: ${JSON.stringify(input.displayName)}`];
  let categoryImport = "";
  if (category.moduleId) {
    options.push(`module: ${JSON.stringify(category.moduleId)}`);
  } else if (category.importName && category.importModule) {
    const spec = category.importModule.endsWith(".ts")
      ? relativeModule(filepath, category.importModule)
      : category.importModule;
    categoryImport = `import { ${category.importName} } from ${JSON.stringify(spec)};\n`;
    options.push(`category: ${category.importName}`);
  }
  if (input.icon) {
    options.push(`icon: ${JSON.stringify(input.icon)}`);
  }
  if (input.order !== undefined) {
    options.push(`order: ${input.order}`);
  }
  if (input.description) {
    options.push(`description: ${JSON.stringify(input.description)}`);
  }
  if (input.permission !== undefined) {
    options.push(`permission: ${serializeValue(input.permission, ctx)}`);
  }
  const indent = indentationText(resolveProjectRoot());
  const imports = [
    importStatement(
      ["PageController", "RegisterPage"],
      DMS_PAGE_MODULE,
      indent,
    ),
    importStatement(["DefaultLayout"], DMS_LAYOUTS_MODULE, indent),
  ].join("\n");
  const optionLines = options
    .map((option) => `${indent}${indent}${option},`)
    .join("\n");
  return `${imports}\n${categoryImport}\n@RegisterPage()\nexport class ${className} extends PageController(\n${indent}${JSON.stringify(input.name)},\n${indent}{\n${optionLines}\n${indent}},\n${indent}DefaultLayout({ fullWidth: true }),\n) {}\n`;
}
