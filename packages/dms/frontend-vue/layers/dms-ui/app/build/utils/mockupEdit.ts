import {
  MOCKUP_PAGE_ID_PATTERN,
  authoredId,
  freeId,
  slugify,
  isWithinPointer,
  nodeAtAddress,
  nodePointer,
  pageFixtures,
  pageIndexOf,
  parseNodePointer,
  siblingsAt,
  type MockupNodeAddress,
  type MockupSpecDocument,
  type MockupSpecNode,
  type MockupSpecPage,
} from "./mockupSpec";
import type { JsonValue } from "../../../../dms-core/app/types/json";
import type { JsonObject } from "./json";
import { withPageReferences } from "./mockupPageReferences";
import { applySectionEdit, type MockupSectionEdit } from "./mockupSections";

/** One change the Studio editor makes to a spec. */
export type MockupEdit =
  | {
      kind: "setOption" | "setText";
      pointer: string;
      key: string;
      /** Undefined removes the option. */
      value: JsonValue | undefined;
    }
  | {
      kind: "insertNode";
      /** The node to insert under, null for the page's own tree. */
      parent: string | null;
      /** The page id. */
      page: string;
      index: number;
      node: MockupSpecNode;
      /** Fixtures the node reads, added to the page by the same edit. */
      fixtures?: JsonObject;
    }
  | {
      kind: "moveNode";
      from: string;
      /** The node to move under, null for the page's own tree. */
      parent: string | null;
      /** Where the node lands among its new siblings, counted without it. */
      index: number;
    }
  | { kind: "duplicateNode"; pointer: string }
  | { kind: "removeNode"; pointer: string }
  | {
      kind: "replaceNode";
      pointer: string;
      node: MockupSpecNode;
      /** Fixtures the node reads, added to its page by the same edit. */
      fixtures?: JsonObject;
    }
  | { kind: "setTitle"; title: string }
  | { kind: "setDesign"; design: string }
  | {
      kind: "updatePage";
      page: string;
      title?: string;
      id?: string;
      /** The page header's icon: empty removes it. */
      icon?: string;
      /** The page header's description: empty removes it. */
      description?: string;
      /** The page header's buttons, replaced as a whole: none removes them. */
      headerActions?: JsonObject[];
    }
  | { kind: "removePage"; page: string }
  | MockupSectionEdit;

/** The pointers of the blocks an edit changes: the ones it reads, moves or removes, and the one it inserts into. A page edit names none, though a new page id rewrites the links to the page. */
export function editTargets(edit: MockupEdit): string[] {
  switch (edit.kind) {
    case "setOption":
    case "setText":
    case "duplicateNode":
    case "removeNode":
    case "replaceNode":
      return [edit.pointer];
    case "insertNode":
      return edit.parent === null ? [] : [edit.parent];
    case "moveNode":
      return edit.parent === null ? [edit.from] : [edit.from, edit.parent];
    default:
      return [];
  }
}

/**
 * What an edit leaves: the new spec, the node it leaves selected and the page
 * it leaves open. An edit that cannot apply answers the very spec it was given.
 */
export interface MockupEditResult {
  spec: MockupSpecDocument;
  select?: string;
  /** Set by the page edits: the page to show next. */
  page?: string;
}

type ListUpdate = (list: MockupSpecNode[]) => MockupSpecNode[];

const PAGE_ID_FALLBACK = "page";

function updateList(
  list: MockupSpecNode[],
  steps: readonly number[],
  update: ListUpdate,
): MockupSpecNode[] {
  const [step, ...rest] = steps;
  if (step === undefined) return update(list);
  return list.map((node, index) =>
    index === step
      ? { ...node, children: updateList(node.children ?? [], rest, update) }
      : node,
  );
}

/** The spec with the list under `parentSteps` of page `page` rewritten. */
function updateSiblings(
  spec: MockupSpecDocument,
  page: number,
  parentSteps: readonly number[],
  update: ListUpdate,
): MockupSpecDocument {
  return {
    ...spec,
    pages: spec.pages.map((entry, index) =>
      index === page
        ? { ...entry, tree: updateList(entry.tree, parentSteps, update) }
        : entry,
    ),
  };
}

function replaceAt<Item>(list: Item[], index: number, item: Item): Item[] {
  return list.map((entry, position) => (position === index ? item : entry));
}

function insertAt<Item>(list: Item[], index: number, item: Item): Item[] {
  return [...list.slice(0, index), item, ...list.slice(index)];
}

function removeAt<Item>(list: Item[], index: number): Item[] {
  return list.filter((_entry, position) => position !== index);
}

/** `node` with an id none of `siblings` carries, when it has an id at all. */
function withFreeId(
  node: MockupSpecNode,
  siblings: readonly MockupSpecNode[],
): MockupSpecNode {
  if (node.id === undefined) return node;
  const taken = new Set(siblings.flatMap((sibling) => sibling.id ?? []));
  const id = freeId(taken, node.id);
  return id === node.id ? node : { ...node, id };
}

function withOption(
  node: MockupSpecNode,
  key: string,
  value: JsonValue | undefined,
): MockupSpecNode {
  const current = node.options ?? {};
  const entries = Object.entries(current).flatMap(
    ([name, entry]): Array<[string, JsonValue]> => {
      if (name !== key) return [[name, entry]];
      return value === undefined ? [] : [[name, value]];
    },
  );
  if (!Object.hasOwn(current, key) && value !== undefined) {
    entries.push([key, value]);
  }
  const { options: _previous, ...rest } = node;
  return entries.length
    ? { ...rest, options: Object.fromEntries(entries) }
    : rest;
}

interface Located {
  address: MockupNodeAddress;
  node: MockupSpecNode;
  siblings: MockupSpecNode[];
  index: number;
  parentSteps: number[];
}

function locate(
  spec: MockupSpecDocument,
  pointer: string,
): Located | undefined {
  const address = parseNodePointer(pointer);
  const page = address && spec.pages[address.page];
  if (!address || !page) return undefined;
  const node = nodeAtAddress(spec, address);
  const siblings = siblingsAt(page, address.steps);
  const index = address.steps.at(-1);
  if (!node || !siblings || index === undefined) return undefined;
  return {
    address,
    node,
    siblings,
    index,
    parentSteps: address.steps.slice(0, -1),
  };
}

/** The steps of the list a node is inserted in, or undefined when it is not a list of `page`. */
function targetSteps(
  spec: MockupSpecDocument,
  page: number,
  parent: string | null,
): number[] | undefined {
  if (parent === null) return spec.pages[page] ? [] : undefined;
  const located = locate(spec, parent);
  if (!located || located.address.page !== page) return undefined;
  return located.address.steps;
}

function listAt(
  spec: MockupSpecDocument,
  page: number,
  steps: readonly number[],
): MockupSpecNode[] {
  const entry = spec.pages[page];
  if (!entry) return [];
  if (!steps.length) return entry.tree;
  return nodeAtAddress(spec, { page, steps: [...steps] })?.children ?? [];
}

function insertNode(
  spec: MockupSpecDocument,
  page: number,
  steps: number[],
  index: number,
  node: MockupSpecNode,
): MockupEditResult {
  const list = listAt(spec, page, steps);
  const at = Math.max(0, Math.min(index, list.length));
  const placed = withFreeId(node, list);
  return {
    spec: updateSiblings(spec, page, steps, (current) =>
      insertAt(current, at, placed),
    ),
    select: nodePointer({ page, steps: [...steps, at] }),
  };
}

/** The spec with `added` in the fixtures of page `page`, which keep what they held. */
function withFixtures(
  spec: MockupSpecDocument,
  page: number,
  added: JsonObject | undefined,
): MockupSpecDocument {
  if (!added || !Object.keys(added).length) return spec;
  return {
    ...spec,
    pages: spec.pages.map((entry, index) =>
      index === page
        ? { ...entry, fixtures: { ...added, ...pageFixtures(entry) } }
        : entry,
    ),
  };
}

/** `steps` as they read once the node at `removed` is gone from its list. */
function stepsAfterRemoval(
  steps: readonly number[],
  removed: readonly number[],
): number[] {
  const depth = removed.length - 1;
  const sameParent = removed
    .slice(0, depth)
    .every((step, level) => steps[level] === step);
  const step = steps[depth];
  const removedStep = removed[depth];
  if (!sameParent || step === undefined || removedStep === undefined) {
    return [...steps];
  }
  return step > removedStep
    ? replaceAt([...steps], depth, step - 1)
    : [...steps];
}

/** `node` in its parent's default slot: a slot is the parent's, and shows one block. */
function withoutSlot(node: MockupSpecNode): MockupSpecNode {
  if (node.slot === undefined) return node;
  const { slot: _slot, ...rest } = node;
  return rest;
}

function moveNode(
  spec: MockupSpecDocument,
  edit: Extract<MockupEdit, { kind: "moveNode" }>,
): MockupEditResult {
  const from = locate(spec, edit.from);
  if (!from) return { spec };
  if (edit.parent !== null && isWithinPointer(edit.parent, edit.from)) {
    return { spec };
  }
  const steps = targetSteps(spec, from.address.page, edit.parent);
  if (!steps) return { spec };
  const target = stepsAfterRemoval(steps, from.address.steps);
  const isSameList =
    target.length === from.parentSteps.length &&
    target.every((step, level) => from.parentSteps[level] === step);
  if (isSameList && edit.index === from.index) return { spec };
  const removed = updateSiblings(
    spec,
    from.address.page,
    from.parentSteps,
    (list) => removeAt(list, from.index),
  );
  const moved = isSameList ? from.node : withoutSlot(from.node);
  return insertNode(removed, from.address.page, target, edit.index, moved);
}

/** `node` and its children without the ids the backend stamped, so their notes stay on the original. */
function withoutStamps(node: MockupSpecNode): MockupSpecNode {
  const { id, ...rest } = node;
  const copy: MockupSpecNode = authoredId(node) === id ? { ...node } : rest;
  if (node.children) copy.children = node.children.map(withoutStamps);
  return copy;
}

function duplicateNode(
  spec: MockupSpecDocument,
  pointer: string,
): MockupEditResult {
  const from = locate(spec, pointer);
  if (!from) return { spec };
  return insertNode(
    spec,
    from.address.page,
    from.parentSteps,
    from.index + 1,
    withoutSlot(withoutStamps(structuredClone(from.node))),
  );
}

function updateNode(
  spec: MockupSpecDocument,
  pointer: string,
  update: (node: MockupSpecNode, siblings: MockupSpecNode[]) => MockupSpecNode,
): MockupEditResult {
  const from = locate(spec, pointer);
  if (!from) return { spec };
  const next = update(from.node, from.siblings);
  return {
    spec: updateSiblings(spec, from.address.page, from.parentSteps, (list) =>
      replaceAt(list, from.index, next),
    ),
    select: pointer,
  };
}

function removeNode(
  spec: MockupSpecDocument,
  pointer: string,
): MockupEditResult {
  const from = locate(spec, pointer);
  if (!from) return { spec };
  return {
    spec: updateSiblings(spec, from.address.page, from.parentSteps, (list) =>
      removeAt(list, from.index),
    ),
  };
}

/** The node that takes the place of `previous`, keeping where it sat. */
function replacement(
  previous: MockupSpecNode,
  next: MockupSpecNode,
): MockupSpecNode {
  const placed: MockupSpecNode = { ...next };
  if (previous.id !== undefined) placed.id = previous.id;
  if (previous.slot !== undefined) placed.slot = previous.slot;
  if (previous.colSpan !== undefined) placed.colSpan = previous.colSpan;
  return placed;
}

function pageIdFor(spec: MockupSpecDocument, title: string): string {
  const taken = new Set(spec.pages.map((page) => page.id));
  return freeId(taken, slugify(title) || PAGE_ID_FALLBACK);
}

function setTitle(spec: MockupSpecDocument, title: string): MockupEditResult {
  return spec.title === title ? { spec } : { spec: { ...spec, title } };
}

/** Names the design system the mockup uses, as its spec's `design`. */
function setDesign(spec: MockupSpecDocument, design: string): MockupEditResult {
  return spec.design === design ? { spec } : { spec: { ...spec, design } };
}

function addPage(
  spec: MockupSpecDocument,
  { title, category }: Extract<MockupEdit, { kind: "addPage" }>,
): MockupEditResult {
  const page: MockupSpecPage = {
    id: pageIdFor(spec, title),
    title,
    ...(category !== undefined && { category }),
    tree: [],
  };
  return { spec: { ...spec, pages: [...spec.pages, page] }, page: page.id };
}

/** `page` with the header fields `edit` sets: an empty one is taken out of the spec. */
function withHeader(
  page: MockupSpecPage,
  edit: Extract<MockupEdit, { kind: "updatePage" }>,
): MockupSpecPage {
  let next: MockupSpecPage = { ...page };
  for (const field of ["icon", "description"] as const) {
    const value = edit[field];
    if (value === undefined) continue;
    if (value === "") {
      const { [field]: _removed, ...rest } = next;
      next = rest;
    } else next[field] = value;
  }
  if (edit.headerActions !== undefined) {
    if (edit.headerActions.length) next.headerActions = edit.headerActions;
    else {
      const { headerActions: _removed, ...rest } = next;
      next = rest;
    }
  }
  return next;
}

function updatePage(
  spec: MockupSpecDocument,
  edit: Extract<MockupEdit, { kind: "updatePage" }>,
): MockupEditResult {
  const index = pageIndexOf(spec, edit.page);
  const page = spec.pages[index];
  if (!page) return { spec };
  const id = edit.id ?? page.id;
  const isIdFree = id === page.id || pageIndexOf(spec, id) === -1;
  if (!MOCKUP_PAGE_ID_PATTERN.test(id) || !isIdFree) return { spec };
  const next = withHeader(
    { ...page, id, title: edit.title ?? page.title },
    edit,
  );
  const updated = { ...spec, pages: replaceAt(spec.pages, index, next) };
  return {
    spec: id === page.id ? updated : withPageReferences(updated, page.id, id),
    page: id,
  };
}

/** `page` as a sub-page of `parent`, or a page of its own without one: it then takes no route, which only a sub-page has. */
function underParent(
  page: MockupSpecPage,
  parent: MockupSpecPage["parent"],
): MockupSpecPage {
  if (parent !== undefined) return { ...page, parent };
  const { parent: _parent, route: _route, ...rest } = page;
  return rest;
}

/** The spec without the page `id`, whose sub-pages go to its own parent. */
function removePage(spec: MockupSpecDocument, id: string): MockupEditResult {
  const index = pageIndexOf(spec, id);
  const removed = spec.pages[index];
  if (!removed || spec.pages.length === 1) return { spec };
  const pages = removeAt(spec.pages, index).map((page) =>
    page.parent === id ? underParent(page, removed.parent) : page,
  );
  return {
    spec: { ...spec, pages },
    page: pages[Math.max(0, index - 1)]?.id,
  };
}

function applyNodeEdit(
  spec: MockupSpecDocument,
  edit: Exclude<
    MockupEdit,
    | {
        kind:
          "setTitle" | "setDesign" | "addPage" | "updatePage" | "removePage";
      }
    | MockupSectionEdit
  >,
): MockupEditResult {
  switch (edit.kind) {
    case "setOption":
    case "setText":
      return updateNode(spec, edit.pointer, (node) =>
        withOption(node, edit.key, edit.value),
      );
    case "insertNode": {
      const page = pageIndexOf(spec, edit.page);
      const steps = targetSteps(spec, page, edit.parent);
      if (!steps) return { spec };
      const inserted = insertNode(spec, page, steps, edit.index, edit.node);
      return {
        ...inserted,
        spec: withFixtures(inserted.spec, page, edit.fixtures),
      };
    }
    case "moveNode":
      return moveNode(spec, edit);
    case "duplicateNode":
      return duplicateNode(spec, edit.pointer);
    case "removeNode":
      return removeNode(spec, edit.pointer);
    case "replaceNode": {
      const replaced = updateNode(spec, edit.pointer, (node, siblings) =>
        withFreeId(
          replacement(node, edit.node),
          siblings.filter((sibling) => sibling !== node),
        ),
      );
      const page = parseNodePointer(edit.pointer)?.page;
      return page === undefined
        ? replaced
        : {
            ...replaced,
            spec: withFixtures(replaced.spec, page, edit.fixtures),
          };
    }
  }
}

/**
 * Applies one edit to a spec without touching it: every field the edit does
 * not name is kept, sibling ids stay unique, and a node never moves into
 * itself.
 */
export function applyMockupEdit(
  spec: MockupSpecDocument,
  edit: MockupEdit,
): MockupEditResult {
  switch (edit.kind) {
    case "setTitle":
      return setTitle(spec, edit.title);
    case "setDesign":
      return setDesign(spec, edit.design);
    case "addPage":
      return addPage(spec, edit);
    case "updatePage":
      return updatePage(spec, edit);
    case "removePage":
      return removePage(spec, edit.page);
    case "addCategory":
    case "updateCategory":
    case "removeCategory":
    case "moveCategory":
    case "movePageTo":
      return { spec: applySectionEdit(spec, edit) };
    default:
      return applyNodeEdit(spec, edit);
  }
}
