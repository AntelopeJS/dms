import { type Catalog, descriptorOf } from "./block-catalog";
import { CONTROLLER_BLOCKS } from "./controller-blocks";
import type { FixtureScope } from "./fixtures";
import { FORM_TYPES, readingFirstRow, rewriteObject } from "./fixtures";
import { checkFixtureAnswer, type FixtureAnswers } from "./fixture-answers";
import { withFieldInputs } from "./form-fields";
import type { JsonObject, MockupIssue, MockupNode } from "./model";
import { sketchLinks } from "./page-links";
import { confineToFixtures } from "./sample-routes";
import { compileSketch, SKETCH_TYPE } from "./sketch";
import {
  componentOptionsOf,
  validateBlockChildren,
  validateBlockOptions,
} from "./validate";
import { userText } from "./warning-text";

/** The page a node is compiled on. */
export interface PageScope extends FixtureScope {
  catalog: Catalog;
  paths: Record<string, string>;
  answers: FixtureAnswers;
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

const sketchKind: NodeKind = {
  resolve: (node, scope) =>
    node.type === SKETCH_TYPE
      ? (pointer) =>
          compileSketch(node, pointer, scope.issues, sketchLinks(scope))
      : undefined,
};

const controllerKind: NodeKind = {
  resolve(node, scope) {
    const descriptor = descriptorOf(node, scope.catalog);
    if (!descriptor?.controllerArg) return undefined;
    const block = CONTROLLER_BLOCKS.get(descriptor.type);
    return (pointer, layoutPath) => {
      if (block) {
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
      return compileChildren(
        withOptions(node, pointer, scope),
        pointer,
        layoutPath,
        scope,
      );
    };
  },
};

const blockKind: NodeKind = {
  resolve(node, scope) {
    const descriptor = descriptorOf(node, scope.catalog);
    if (!descriptor) return undefined;
    return (pointer, layoutPath) => {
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
      validateBlockOptions(
        descriptor,
        node,
        compiled.options,
        `${pointer}/options`,
        scope,
      );
      validateBlockChildren(
        descriptor,
        node,
        pointer,
        scope.issues,
        (child) => descriptorOf(child, scope.catalog)?.type ?? child.type,
      );
      const options = withFieldInputs(
        descriptor,
        compiled.options,
        `${pointer}/options`,
        scope.issues,
      );
      return compileChildren(
        { ...compiled, options: componentOptionsOf(descriptor, options) },
        pointer,
        layoutPath,
        scope,
      );
    };
  },
};

function unknownIssue(node: MockupNode, pointer: string): MockupIssue {
  if (node.type !== undefined) {
    return {
      path: `${pointer}/type`,
      message: `no block type is registered as "${node.type}"`,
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
    return compileChildren(
      withOptions(node, pointer, scope),
      pointer,
      layoutPath,
      scope,
    );
  },
};

const NODE_KINDS: readonly NodeKind[] = [
  sketchKind,
  controllerKind,
  blockKind,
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
