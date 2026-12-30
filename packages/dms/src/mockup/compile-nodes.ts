import type { BlockTypeDescriptor } from "@antelopejs/interface-dms/base/block-types";
import { type Catalog, descriptorOf } from "./block-catalog";
import type { CompositionDefinitions } from "../utils/named-compositions";
import { drawnComposition } from "./built-by";
import { COMPOSITION_TYPE } from "./compositions";
import { CONTROLLER_BLOCKS } from "./controller-blocks";
import { DMS_VERSION } from "./dms-version";
import type { FixtureScope } from "./fixtures";
import { FORM_TYPES, readingFirstRow, rewriteObject } from "./fixtures";
import { checkFixtureAnswer, type FixtureAnswers } from "./fixture-answers";
import { withFieldInputs } from "./form-fields";
import type { JsonObject, MockupIssue, MockupNode } from "./model";
import { sketchLinks } from "./page-links";
import { confineToFixtures } from "./sample-routes";
import { SKETCH_TYPE } from "./sketch";
import { compileSketchNode } from "./sketch-link";
import { type SketchVocabulary, vocabularyReader } from "./sketch-vocabulary";
import {
  componentOptionsOf,
  validateBlockChildren,
  validateBlockOptions,
} from "./validate";
import { userText } from "./warning-text";

/** The page a node is compiled on. */
export interface PageScope extends FixtureScope {
  catalog: Catalog;
  /** The named compositions its Composition blocks may use. */
  definitions: CompositionDefinitions;
  /** The named compositions its Composition blocks use, filled as they compile. */
  used: Set<string>;
  vocabulary: SketchVocabulary;
  paths: Record<string, string>;
  answers: FixtureAnswers;
  /** The names of the custom components a node may draw by its `componentName`, which the dashboard registers: none for a spec a person wrote. */
  moduleComponents?: ReadonlySet<string>;
}

type NodeCompiler = (pointer: string, layoutPath: string) => MockupNode;

/**
 * One kind of node: `resolve` answers how to compile `node` when it is of
 * this kind. {@link NODE_KINDS} tries each kind in order.
 */
interface NodeKind {
  resolve(node: MockupNode, scope: PageScope): NodeCompiler | undefined;
}

function compileChildren(
  node: MockupNode,
  pointer: string,
  layoutPath: string,
  scope: PageScope,
): MockupNode {
  if (!node.children) return node;
  const children = node.children.map((child, index) => {
    const childPointer = `${pointer}/children/${index}`;
    const childPath = `${layoutPath}.${child.id ?? index}`;
    if (Object.hasOwn(scope.paths, childPath)) {
      scope.issues.push({
        path: child.id === undefined ? childPointer : `${childPointer}/id`,
        message: `another child of this block already has the id "${child.id ?? index}"`,
        ...userText("Two children share an id", "Give one of them another id"),
      });
    }
    return compileNode(child, childPointer, childPath, scope);
  });
  return { ...node, children };
}

function checkChildren(
  descriptor: BlockTypeDescriptor,
  node: MockupNode,
  pointer: string,
  scope: PageScope,
): void {
  validateBlockChildren(
    descriptor,
    node,
    pointer,
    scope.issues,
    (child) => descriptorOf(child, scope.catalog)?.type ?? child.type,
  );
}

function withOptions(
  node: MockupNode,
  pointer: string,
  scope: PageScope,
): MockupNode & { options: JsonObject } {
  return {
    ...node,
    options: rewriteObject(node.options ?? {}, `${pointer}/options`, scope),
  };
}

function compileAsWritten(
  node: MockupNode,
  pointer: string,
  layoutPath: string,
  scope: PageScope,
): MockupNode {
  return compileChildren(
    withOptions(node, pointer, scope),
    pointer,
    layoutPath,
    scope,
  );
}

/** What a sketch of the page is compiled against: the page's issues, its links and the variables it may read. */
export function sketchScope(scope: PageScope) {
  const { issues } = scope;
  return { issues, links: sketchLinks(scope), drawn: vocabularyReader(scope) };
}

const sketchKind: NodeKind = {
  resolve: (node, scope) =>
    node.type === SKETCH_TYPE
      ? (pointer) => compileSketchNode(node, pointer, scope, sketchScope(scope))
      : undefined,
};

const controllerKind: NodeKind = {
  resolve(node, scope) {
    const descriptor = descriptorOf(node, scope.catalog);
    if (!descriptor) return undefined;
    const block = CONTROLLER_BLOCKS.get(descriptor.type);
    if (!descriptor.controllerArg && !block) return undefined;
    return (pointer, layoutPath) => {
      if (block) {
        checkChildren(descriptor, node, pointer, scope);
        const built = block.compile(node, pointer, scope);
        return compileChildren(built, pointer, layoutPath, scope);
      }
      scope.issues.push({
        path: pointer,
        message: `${descriptor.type} needs a controller class, which a mockup cannot build: draw it with a sketch`,
        ...userText(
          `${descriptor.type} cannot be built here`,
          "Draw it with a sketch",
        ),
      });
      return compileAsWritten(node, pointer, layoutPath, scope);
    };
  },
};

function compileBlock(
  descriptor: BlockTypeDescriptor,
  node: MockupNode,
  pointer: string,
  layoutPath: string,
  scope: PageScope,
): MockupNode {
  const rewritten = withOptions(node, pointer, scope);
  const compiled = FORM_TYPES.has(descriptor.type)
    ? {
        ...rewritten,
        options: readingFirstRow(
          node.options?.fetchUrl,
          rewritten.options,
          scope,
        ),
      }
    : rewritten;
  const at = `${pointer}/options`;
  validateBlockOptions(descriptor, node, compiled.options, at, scope);
  checkChildren(descriptor, node, pointer, scope);
  const options = withFieldInputs(
    descriptor,
    compiled.options,
    at,
    scope.issues,
  );
  return compileChildren(
    { ...compiled, options: componentOptionsOf(descriptor, options) },
    pointer,
    layoutPath,
    scope,
  );
}

/**
 * A Composition, drawn with its named composition's tree when it uses one,
 * its link to the custom component that builds it kept (see
 * {@link drawnComposition}).
 */
const compositionKind: NodeKind = {
  resolve(node, scope) {
    const descriptor = descriptorOf(node, scope.catalog);
    if (descriptor?.type !== COMPOSITION_TYPE) return undefined;
    return (pointer, layoutPath) => {
      const drawn = drawnComposition(
        node.options ?? {},
        `${pointer}/options`,
        scope.definitions,
      );
      if (drawn.uses !== undefined) scope.used.add(drawn.uses);
      scope.issues.push(...drawn.issues);
      const compiled = compileBlock(
        descriptor,
        { ...node, options: drawn.checked },
        pointer,
        layoutPath,
        scope,
      );
      return { ...compiled, options: drawn.draw(compiled.options ?? {}) };
    };
  },
};

const blockKind: NodeKind = {
  resolve(node, scope) {
    const descriptor = descriptorOf(node, scope.catalog);
    if (!descriptor) return undefined;
    return (pointer, layoutPath) =>
      compileBlock(descriptor, node, pointer, layoutPath, scope);
  },
};

const moduleComponentKind: NodeKind = {
  resolve: (node, scope) =>
    node.type === undefined &&
    node.componentName !== undefined &&
    scope.moduleComponents?.has(node.componentName)
      ? (pointer, layoutPath) =>
          compileAsWritten(node, pointer, layoutPath, scope)
      : undefined,
};

function unknownIssue(node: MockupNode, pointer: string): MockupIssue {
  if (node.type !== undefined) {
    return {
      path: `${pointer}/type`,
      message: `no block type is registered as "${node.type}" in DMS ${DMS_VERSION}: a spec that uses it needs the module that registers it, or a newer DMS`,
      ...userText(
        `Unknown block type "${node.type}"`,
        "Use a registered block type",
      ),
    };
  }
  if (node.componentName !== undefined) {
    return {
      path: `${pointer}/componentName`,
      message: `no registered block emits the component "${node.componentName}"`,
      ...userText(
        `Unknown component "${node.componentName}"`,
        "Use a registered block's component",
      ),
    };
  }
  return {
    path: pointer,
    message: "a node needs a type or a componentName",
    ...userText("A block has no type", "Give it a type"),
  };
}

/** Emitted as written: the preview draws its `unknown_block` notice. */
const unknownKind: NodeKind = {
  resolve: (node, scope) => (pointer, layoutPath) => {
    scope.issues.push(unknownIssue(node, pointer));
    return compileAsWritten(node, pointer, layoutPath, scope);
  },
};

const NODE_KINDS: readonly NodeKind[] = [
  sketchKind,
  controllerKind,
  compositionKind,
  blockKind,
  moduleComponentKind,
  unknownKind,
];

/** A compiled node as its tree draws it: on the fixtures alone, its options reach no live route. */
function drawnOn(node: MockupNode, scope: PageScope): MockupNode {
  if (!node.options) return node;
  return { ...node, options: confineToFixtures(node.options, scope) };
}

export function compileNode(
  node: MockupNode,
  pointer: string,
  layoutPath: string,
  scope: PageScope,
): MockupNode {
  scope.paths[layoutPath] = pointer;
  const descriptor = descriptorOf(node, scope.catalog);
  if (descriptor) checkFixtureAnswer(descriptor, node, pointer, scope);
  for (const kind of NODE_KINDS) {
    const compile = kind.resolve(node, scope);
    if (compile) return drawnOn(compile(pointer, layoutPath), scope);
  }
  return node;
}

/** What every layout path of a page's tree starts with: `block-<root index>`, as the frame names its roots. */
export const ROOT_LAYOUT_PREFIX = "block-";
