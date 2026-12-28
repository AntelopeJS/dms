import type {
  ConfigObject,
  PageLive,
  PagePermission,
} from "@antelopejs/interface-dms-builder";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  type CallExpression,
  type ClassDeclaration,
  type Identifier,
  Node,
  type ObjectLiteralExpression,
  type Project,
  type SourceFile,
  SyntaxKind,
} from "ts-morph";
import { objectLiteralToValue, optionValue } from "./config-literal";
import { optionMember, stringConstant } from "./constant-value";
import { unwrapExpression } from "./expression";
import {
  getCalleeName,
  getExtendsCall,
  getIdentifierProperty,
  getObjectProperty,
} from "./literals";
import { isBoolean, isNumber, isString } from "./scalar-guards";

export interface CategoryRecord {
  ref: string;
  id: string;
  fullSlug: string;
  displayName: string;
  icon?: string;
  /** Its place among its siblings in the menu, lowest first. */
  order?: number;
  parentRef?: string;
  importName?: string;
  importModule?: string;
  moduleId?: string;
  /** For a module's root: the file whose `RegisterModule` call declares it. */
  registeredIn?: string;
  /**
   * Whether the sidebar shows it as a section, a header over its entries: a
   * `label` at the top of the sidebar or of a module's.
   */
  section: boolean;
  /** `"footer"` when the declaration pins the entry in the sidebar footer. */
  placement?: "footer";
}

export const DMS_PAGE_MODULE = "@antelopejs/interface-dms/page";

export interface PageRecord {
  ref: string;
  id: string;
  /** Its part of the address under its category: its `urlSlug` option, else its id. */
  urlSlug: string;
  displayName: string;
  categoryRef: string;
  filepath: string;
  icon?: string;
  order?: number;
  description?: string;
  hidden?: boolean;
  permission?: PagePermission;
  /** The page's `live` options, when it is live and they are plain data. */
  live?: PageLive;
  moduleId?: string;
  classNode: ClassDeclaration;
  optionsNode?: ObjectLiteralExpression;
}

export interface ScanResult {
  pages: Map<string, PageRecord>;
  categories: Map<string, CategoryRecord>;
}

interface ExportedCategory {
  id: string;
  urlSlug: string;
  parentName?: string;
}

const EXPORTED_CATEGORIES = new Map<string, ExportedCategory>([
  ["pagesCategory", { id: "pages", urlSlug: "/" }],
  ["modulesCategory", { id: "modules", urlSlug: "modules" }],
  ["settingsCategory", { id: "settings", urlSlug: "settings" }],
  [
    "workspaceSettingsCategory",
    { id: "workspace", urlSlug: "workspace", parentName: "settingsCategory" },
  ],
  [
    "accountSettingsCategory",
    { id: "user", urlSlug: "user", parentName: "settingsCategory" },
  ],
]);

export const CATEGORY_FACTORIES = new Set(["Category", "RootCategory"]);

/** The factory that writes a section at the top of the sidebar. */
export const SECTION_FACTORY = "RootCategory";

/**
 * Whether a declared category is a section, as the sidebar draws it: a
 * `label`, which `RootCategory` defaults to, at the top of the sidebar or
 * directly under a module's root. A label nested deeper draws as an entry.
 */
function isSection(
  factory: string,
  opts: ObjectLiteralExpression,
  parent: CategoryRecord | undefined,
): boolean {
  const type = stringConstant(getObjectProperty(opts, "type"));
  const label =
    type === "label" || (type === undefined && factory === SECTION_FACTORY);
  return label && (parent === undefined || isModuleRoot(parent));
}

function isFooterPlacement(value: unknown): value is "footer" {
  return value === "footer";
}

/**
 * Whether `category` is a section at the top of the sidebar, the only entry
 * the dashboard pins in its footer: a module's sections stay in its menu.
 */
export function isTopLevelSection(category: CategoryRecord): boolean {
  return category.section && category.parentRef === undefined;
}

/** Whether `category` is the root a `RegisterModule` call declares, not a record made up for a page's `module` option. */
export function isModuleRoot(category: CategoryRecord): boolean {
  return category.parentRef === "modules" && category.moduleId !== undefined;
}

export function joinSlug(parentSlug: string, urlSlug: string): string {
  const raw = parentSlug ? `${parentSlug}/${urlSlug}` : `/${urlSlug}`;
  const collapsed = raw.replace(/\/+/g, "/");
  if (collapsed !== "/" && collapsed.endsWith("/")) {
    return collapsed.slice(0, -1);
  }
  return collapsed;
}

/**
 * A page option written as an object literal: a page's `permission`, which the
 * DMS types as `Partial<Permission> | Action`, or its `live` options. Only a
 * literal is data; an `Action` or a constant reads back as absent.
 */
function readObjectOption(
  opts: ObjectLiteralExpression,
  name: string,
): ConfigObject | undefined {
  const node = getObjectProperty(opts, name);
  if (!node || !Node.isObjectLiteralExpression(node)) {
    return undefined;
  }
  const value = objectLiteralToValue(node);
  return value.fullyLiteral ? value.value : undefined;
}

/** A page's, a category's or a module's option read as the value it holds when that value passes `is`. */
function readOption<Value>(
  opts: ObjectLiteralExpression,
  name: string,
  is: (value: unknown) => value is Value,
): Value | undefined {
  const value = optionValue(opts, name);
  return is(value) ? value : undefined;
}

/** A `Category` or `RootCategory` call as one declaration makes it, directly or through a helper function. */
interface CategoryCall {
  factory: string;
  id: string;
  /** The object literal that writes the option `name`. */
  optionsFor: (name: string) => ObjectLiteralExpression;
  parent?: Identifier;
}

function returnedExpression(declaration: Node): Node | undefined {
  const fn = Node.isVariableDeclaration(declaration)
    ? declaration.getInitializer()
    : declaration;
  if (
    !Node.isFunctionDeclaration(fn) &&
    !Node.isArrowFunction(fn) &&
    !Node.isFunctionExpression(fn)
  ) {
    return undefined;
  }
  const body = fn.getBody();
  return Node.isBlock(body)
    ? body.getStatements().find(Node.isReturnStatement)?.getExpression()
    : body;
}

/** The arguments `call` passes, by the name of the parameter of `helper` each one fills. */
function argumentsByName(
  call: CallExpression,
  helper: Node,
): Map<string, Node> {
  const args = call.getArguments();
  const fn = Node.isVariableDeclaration(helper)
    ? helper.getInitializerOrThrow()
    : helper;
  const parameters = Node.isParametered(fn) ? fn.getParameters() : [];
  return new Map(
    parameters.flatMap((parameter, index): [string, Node][] => {
      const arg = args[index];
      return arg ? [[parameter.getName(), arg]] : [];
    }),
  );
}

/** Where an option of the helper's literal is written: in the caller's literal when a spread of it wins. */
function writtenIn(
  opts: ObjectLiteralExpression,
  args: Map<string, Node>,
  name: string,
): ObjectLiteralExpression {
  for (const property of opts.getProperties().toReversed()) {
    if (Node.isSpreadAssignment(property)) {
      const spread = args.get(property.getExpression().getText());
      if (
        spread &&
        Node.isObjectLiteralExpression(spread) &&
        optionMember(spread, name)
      ) {
        return spread;
      }
    } else if (optionMember(opts, name) === property) {
      return opts;
    }
  }
  return opts;
}

/** The factory call `call` makes, with the arguments its parameters stand for when a helper function makes it. */
function factoryCall(
  call: CallExpression,
): { declaring: CallExpression; args: Map<string, Node> } | undefined {
  const factory = getCalleeName(call);
  if (!factory) return undefined;
  if (CATEGORY_FACTORIES.has(factory)) {
    return { declaring: call, args: new Map() };
  }
  const symbol = call.getExpression().getSymbol();
  const helper = (symbol?.getAliasedSymbol() ?? symbol)?.getDeclarations()[0];
  const returned = helper && returnedExpression(helper);
  return returned && Node.isCallExpression(returned)
    ? { declaring: returned, args: argumentsByName(call, helper) }
    : undefined;
}

/**
 * The category a call declares: the factory's own call, or a call of a helper
 * function returning one, whose parameters stand for the arguments passed.
 */
function categoryCall(call: CallExpression): CategoryCall | undefined {
  const made = factoryCall(call);
  const factory = made && getCalleeName(made.declaring);
  if (!factory || !CATEGORY_FACTORIES.has(factory)) return undefined;
  const { declaring, args } = made;
  const [idArg, passedOptions] = declaring.getArguments();
  const optsArg = passedOptions && unwrapExpression(passedOptions);
  const id = stringConstant(args.get(idArg?.getText() ?? "") ?? idArg);
  if (!id || !optsArg || !Node.isObjectLiteralExpression(optsArg)) {
    return undefined;
  }
  const optionsFor = (name: string) => writtenIn(optsArg, args, name);
  const named = getIdentifierProperty(optionsFor("category"), "category");
  const passed = named && args.get(named.getText());
  const parent = passed && Node.isIdentifier(passed) ? passed : named;
  return { factory, id, optionsFor, parent };
}

/** Where the name an option refers to is declared, imports followed. */
function declarationOf(name: Identifier): Node | undefined {
  const parent = name.getParent();
  if (!Node.isShorthandPropertyAssignment(parent)) {
    return name.getDefinitionNodes()[0];
  }
  const symbol = parent.getValueSymbol();
  return (symbol?.getAliasedSymbol() ?? symbol)?.getDeclarations()[0];
}

const reportedSkips = new Set<string>();

/** Says once that `cls` extends `PageController` but the builder cannot list it, since its id or its options are code rather than literals. */
function warnSkipped(cls: ClassDeclaration): void {
  const where = `${cls.getSourceFile().getFilePath()}#${cls.getName() ?? "(anonymous)"}`;
  if (reportedSkips.has(where)) return;
  reportedSkips.add(where);
  Logging.Warn(
    `[DMS] the page ${where} is not listed: its id is not a string literal or a constant of one, or its options are not an object literal`,
  );
}

class SourceScanner {
  private readonly pages = new Map<string, PageRecord>();
  private readonly categories = new Map<string, CategoryRecord>();
  private readonly byDecl = new Map<Node, CategoryRecord>();
  private readonly moduleRoots = new Map<
    string,
    { root: CategoryRecord; def?: CategoryRecord }
  >();

  constructor(private readonly project: Project) {}

  public scan(): ScanResult {
    const sourceFiles = this.project
      .getSourceFiles()
      .filter((sf) => !sf.isInNodeModules());
    for (const sourceFile of sourceFiles) {
      this.collectModules(sourceFile);
    }
    for (const sourceFile of sourceFiles) {
      this.collectCategories(sourceFile);
    }
    for (const sourceFile of sourceFiles) {
      for (const cls of sourceFile.getClasses()) {
        this.scanClass(cls);
      }
    }
    return { pages: this.pages, categories: this.categories };
  }

  private collectCategories(sourceFile: SourceFile): void {
    for (const decl of sourceFile.getVariableDeclarations()) {
      const init = decl.getInitializer();
      if (!init || !Node.isCallExpression(init)) {
        continue;
      }
      this.resolveVarCategory(decl);
    }
  }

  private collectModules(sourceFile: Node): void {
    for (const call of sourceFile.getDescendantsOfKind(
      SyntaxKind.CallExpression,
    )) {
      if (getCalleeName(call) === "RegisterModule") {
        this.registerModule(call);
      }
    }
  }

  private registerModule(call: CallExpression): void {
    const arg = call.getArguments()[0];
    if (!arg || !Node.isObjectLiteralExpression(arg)) {
      return;
    }
    const id = stringConstant(getObjectProperty(arg, "id"));
    if (!id) {
      return;
    }
    const root: CategoryRecord = {
      ref: `modules.${id}`,
      id,
      fullSlug: `/modules/${id}`,
      displayName: readOption(arg, "title", isString) ?? id,
      parentRef: "modules",
      moduleId: id,
      registeredIn: call.getSourceFile().getFilePath(),
      section: false,
    };
    this.categories.set(root.ref, root);
    this.moduleRoots.set(id, { root, def: this.buildModuleDefault(arg, root) });
    const declaration = call.getParent();
    if (Node.isVariableDeclaration(declaration)) {
      this.byDecl.set(declaration, root);
    }
  }

  private buildModuleDefault(
    arg: ObjectLiteralExpression,
    root: CategoryRecord,
  ): CategoryRecord | undefined {
    const defCat = getObjectProperty(arg, "defaultCategory");
    if (!defCat || !Node.isObjectLiteralExpression(defCat)) {
      return undefined;
    }
    const urlSlug =
      stringConstant(getObjectProperty(defCat, "urlSlug")) ?? "pages";
    const def: CategoryRecord = {
      ref: `${root.ref}.pages`,
      id: "pages",
      fullSlug: joinSlug(root.fullSlug, urlSlug),
      displayName: readOption(defCat, "displayName", isString) ?? "pages",
      parentRef: root.ref,
      moduleId: root.moduleId,
      section: true,
    };
    this.categories.set(def.ref, def);
    return def;
  }

  private scanClass(cls: ClassDeclaration): void {
    const call = getExtendsCall(cls);
    if (!call || getCalleeName(call) !== "PageController") {
      return;
    }
    const [idArg, optsArg] = call.getArguments();
    const id = stringConstant(idArg);
    if (!id || !optsArg || !Node.isObjectLiteralExpression(optsArg)) {
      warnSkipped(cls);
      return;
    }
    const category = this.resolveParent(
      getIdentifierProperty(optsArg, "category"),
      optsArg,
    );
    const urlSlug = readOption(optsArg, "urlSlug", isString) ?? id;
    const ref = joinSlug(category?.fullSlug ?? "", urlSlug);
    this.pages.set(ref, {
      ref,
      id,
      urlSlug,
      displayName: readOption(optsArg, "displayName", isString) ?? id,
      categoryRef: category?.ref ?? "",
      filepath: cls.getSourceFile().getFilePath(),
      icon: readOption(optsArg, "icon", isString),
      order: readOption(optsArg, "order", isNumber),
      description: readOption(optsArg, "description", isString),
      hidden: readOption(optsArg, "hidden", isBoolean),
      permission: readObjectOption(optsArg, "permission"),
      live: readObjectOption(optsArg, "live"),
      moduleId: stringConstant(getObjectProperty(optsArg, "module")),
      classNode: cls,
      optionsNode: optsArg,
    });
  }

  private resolveParent(
    category: Identifier | undefined,
    moduleOptions: ObjectLiteralExpression,
  ): CategoryRecord | undefined {
    if (category) {
      return this.resolveCategoryRef(category);
    }
    const moduleId = stringConstant(getObjectProperty(moduleOptions, "module"));
    return moduleId ? this.resolveModuleRoot(moduleId) : undefined;
  }

  private resolveModuleRoot(moduleId: string): CategoryRecord {
    const found = this.moduleRoots.get(moduleId);
    if (found) {
      return found.def ?? found.root;
    }
    const ref = `modules.${moduleId}`;
    const record: CategoryRecord = {
      ref,
      id: moduleId,
      fullSlug: `/modules/${moduleId}`,
      displayName: moduleId,
      parentRef: "modules",
      section: false,
    };
    this.categories.set(ref, record);
    return record;
  }

  private resolveCategoryRef(idNode: Identifier): CategoryRecord | undefined {
    const decl = declarationOf(idNode);
    if (!decl) {
      return undefined;
    }
    const cached = this.byDecl.get(decl);
    if (cached) {
      return cached;
    }
    const declaredIn = decl.getSourceFile();
    if (declaredIn.isInNodeModules() || declaredIn.isDeclarationFile()) {
      return this.resolveExported(
        Node.isVariableDeclaration(decl) ? decl.getName() : idNode.getText(),
      );
    }
    if (Node.isVariableDeclaration(decl)) {
      return this.resolveVarCategory(decl);
    }
    return undefined;
  }

  private resolveExported(name: string): CategoryRecord | undefined {
    const exported = EXPORTED_CATEGORIES.get(name);
    if (!exported) {
      return undefined;
    }
    const { id, urlSlug, parentName } = exported;
    const parent = parentName ? this.resolveExported(parentName) : undefined;
    const record: CategoryRecord = {
      ref: parent ? `${parent.ref}.${id}` : id,
      id,
      fullSlug: joinSlug(parent?.fullSlug ?? "", urlSlug),
      displayName: id,
      parentRef: parent?.ref,
      importName: name,
      importModule: DMS_PAGE_MODULE,
      section: id === "pages",
    };
    this.categories.set(record.ref, record);
    return record;
  }

  private resolveVarCategory(decl: Node): CategoryRecord | undefined {
    if (!Node.isVariableDeclaration(decl)) {
      return undefined;
    }
    const init = decl.getInitializer();
    if (!init || !Node.isCallExpression(init)) {
      return undefined;
    }
    const declared = categoryCall(init);
    return declared && this.buildCategory(decl, declared);
  }

  private buildCategory(
    decl: Node,
    { id, factory, optionsFor, parent: parentName }: CategoryCall,
  ): CategoryRecord {
    const parent = this.resolveParent(parentName, optionsFor("module"));
    const urlSlug =
      readOption(optionsFor("urlSlug"), "urlSlug", isString) ?? id;
    const record: CategoryRecord = {
      ref: parent ? `${parent.ref}.${id}` : id,
      id,
      fullSlug: joinSlug(parent?.fullSlug ?? "", urlSlug),
      displayName:
        readOption(optionsFor("displayName"), "displayName", isString) ?? id,
      icon: readOption(optionsFor("icon"), "icon", isString),
      order: readOption(optionsFor("order"), "order", isNumber),
      parentRef: parent?.ref,
      importName: Node.isVariableDeclaration(decl) ? decl.getName() : undefined,
      importModule: decl.getSourceFile().getFilePath(),
      section: isSection(factory, optionsFor("type"), parent),
      placement: readOption(
        optionsFor("placement"),
        "placement",
        isFooterPlacement,
      ),
    };
    this.byDecl.set(decl, record);
    this.categories.set(record.ref, record);
    return record;
  }
}

export function scanProject(project: Project): ScanResult {
  return new SourceScanner(project).scan();
}
