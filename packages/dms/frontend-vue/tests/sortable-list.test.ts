// @vitest-environment jsdom
/**
 * The sortable list of the column menu and the kanban: SortableJS moves the
 * dragged element in the DOM, the list puts it back and changes its array, and
 * Vue renders the new order. The drags are replayed as SortableJS reports
 * them, DOM moves included.
 *
 * @packageDocumentation
 */
import { createApp, h, nextTick, reactive, type App } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import Sortable from "sortablejs";
import type { SortableListChange } from "../layers/dms-ui/app/entries/components/sortable/SortableList";
import { defined } from "./helpers/defined";

interface FakeSortable {
  el: HTMLElement;
  options: Sortable.Options;
}

type DragReplay = Partial<
  Pick<Sortable.SortableEvent, "item" | "from" | "oldIndex" | "newIndex">
>;
type DragCallback = "onStart" | "onUpdate" | "onEnd" | "onAdd" | "onRemove";

/** A complete SortableJS event: the replayed fields, and empty stand-ins for the rest. */
class ReplayedDrag extends Event implements Sortable.SortableEvent {
  readonly clone = document.createElement("div");
  readonly from: HTMLElement;
  readonly item: HTMLElement;
  readonly items: HTMLElement[];
  readonly newIndex: number | undefined;
  readonly oldIndex: number | undefined;
  override readonly target: HTMLElement;
  readonly to: HTMLElement;
  readonly oldDraggableIndex: number | undefined;
  readonly newDraggableIndex: number | undefined;
  readonly pullMode = undefined;
  readonly oldIndicies = [];
  readonly newIndicies = [];
  readonly swapItem = null;

  constructor(replay: DragReplay) {
    super("replay");
    this.from = replay.from ?? document.createElement("div");
    this.item = replay.item ?? document.createElement("div");
    this.items = [this.item];
    this.newIndex = replay.newIndex;
    this.oldIndex = replay.oldIndex;
    this.target = this.item;
    this.to = this.from;
    this.oldDraggableIndex = replay.oldIndex;
    this.newDraggableIndex = replay.newIndex;
  }
}

function drag(sortable: FakeSortable, name: DragCallback, replay: DragReplay) {
  const handler = sortable.options[name];
  if (!handler) throw new Error(`${name} is not registered`);
  handler.call(sortable.options, new ReplayedDrag(replay));
}

const instances: FakeSortable[] = [];

const { default: SortableList } =
  await import("../layers/dms-ui/app/entries/components/sortable/SortableList");

interface Card {
  id: string;
}

let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  instances.length = 0;
  document.body.replaceChildren();
});

type Change = SortableListChange<Card>;

/** Lists of one group, each bound with `v-model:list`. */
function mountLists(columns: Card[][], changes: Change[][]) {
  const lists = reactive(columns.map((cards) => [...cards]));
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () =>
      lists.map((list, index) =>
        h(
          SortableList<Card>,
          {
            list,
            "onUpdate:list": (next: Card[]) => (lists[index] = next),
            itemKey: (card: Card) => card.id,
            group: "board",
            onChange: (change: Change) => defined(changes[index]).push(change),
          },
          { item: ({ element }: { element: Card }) => h("p", element.id) },
        ),
      ),
  });
  app.mount(host);
  for (const element of host.children) {
    if (!(element instanceof HTMLElement)) continue;
    const sortable = Sortable.get(element);
    if (sortable) instances.push({ el: element, options: sortable.options });
  }
  return lists;
}

const ids = (cards: Card[]) => cards.map((card) => card.id);

const texts = (sortable: FakeSortable) =>
  [...sortable.el.children].map((child) => child.textContent);

/** The DOM move SortableJS makes before it reports a drop. */
function moveElement(
  from: HTMLElement,
  oldIndex: number,
  to: HTMLElement,
  newIndex: number,
) {
  const item = defined(
    from.querySelectorAll<HTMLElement>(":scope > *")[oldIndex],
  );
  item.remove();
  to.insertBefore(item, to.children[newIndex] ?? null);
  return item;
}

describe("a sortable list", () => {
  it("reorders its items where they were dropped", async () => {
    const changes: Change[][] = [[]];
    const lists = mountLists(
      [[{ id: "a" }, { id: "b" }, { id: "c" }]],
      changes,
    );
    await nextTick();
    const [sortable] = instances;
    const call = (name: DragCallback, event: DragReplay) =>
      drag(defined(sortable), name, event);

    call("onStart", {
      item: defined(sortable).el.querySelectorAll<HTMLElement>(":scope > *")[0],
      oldIndex: 0,
    });
    const item = moveElement(defined(sortable).el, 0, defined(sortable).el, 2);
    call("onUpdate", {
      from: defined(sortable).el,
      item,
      oldIndex: 0,
      newIndex: 2,
    });
    call("onEnd", {});
    await nextTick();

    expect(ids(defined(lists[0]))).toEqual(["b", "c", "a"]);
    expect(texts(defined(sortable))).toEqual(["b", "c", "a"]);
    expect(changes[0]).toEqual([
      { moved: { element: { id: "a" }, oldIndex: 0, newIndex: 2 } },
    ]);
  });

  it("moves an item to another list of its group", async () => {
    const changes: Change[][] = [[], []];
    const lists = mountLists(
      [[{ id: "a" }, { id: "b" }], [{ id: "c" }]],
      changes,
    );
    await nextTick();
    const [source, target] = instances;
    drag(defined(source), "onStart", {
      item: defined(source).el.querySelectorAll<HTMLElement>(":scope > *")[1],
      oldIndex: 1,
    });
    const item = moveElement(defined(source).el, 1, defined(target).el, 0);

    drag(defined(target), "onAdd", {
      from: defined(source).el,
      item,
      oldIndex: 1,
      newIndex: 0,
    });
    drag(defined(source), "onRemove", {
      from: defined(source).el,
      item,
      oldIndex: 1,
      newIndex: 0,
    });
    drag(defined(source), "onEnd", {});
    await nextTick();

    expect(ids(defined(lists[0]))).toEqual(["a"]);
    expect(ids(defined(lists[1]))).toEqual(["b", "c"]);
    expect(texts(defined(source))).toEqual(["a"]);
    expect(texts(defined(target))).toEqual(["b", "c"]);
    expect(changes[1]).toEqual([
      { added: { element: { id: "b" }, newIndex: 0 } },
    ]);
    expect(changes[0]).toEqual([
      { removed: { element: { id: "b" }, oldIndex: 1 } },
    ]);
  });

  it.each([
    {
      name: "moves the dragged item when another one arrives above it (fails when the list is cut at the index the drag started from)",
      refreshed: ["new", "a", "b"],
      left: ["new", "a"],
    },
    {
      name: "keeps the other items when the dragged one is gone (fails when the drop always cuts the list)",
      refreshed: ["a"],
      left: ["a"],
    },
  ])("$name", async ({ refreshed, left }) => {
    const lists = mountLists([[{ id: "a" }, { id: "b" }], []], [[], []]);
    await nextTick();
    const source = defined(instances[0]);
    const target = defined(instances[1]);
    drag(source, "onStart", {
      item: defined(source.el.querySelectorAll<HTMLElement>(":scope > *")[1]),
      oldIndex: 1,
    });
    const item = moveElement(source.el, 1, target.el, 0);

    lists[0] = refreshed.map((id) => ({ id }));
    await nextTick();
    drag(target, "onAdd", { from: source.el, item, oldIndex: 1, newIndex: 0 });
    drag(source, "onRemove", {
      from: source.el,
      item,
      oldIndex: 1,
      newIndex: 0,
    });
    drag(source, "onEnd", {});
    await nextTick();

    expect(texts(source)).toEqual(left);
    expect(texts(target)).toEqual(["b"]);
  });

  it("passes SortableJS the options of the list", async () => {
    mountLists([[{ id: "a" }]], [[]]);
    await nextTick();
    expect(defined(instances[0]).options).toMatchObject({
      group: { name: "board" },
      preventOnFilter: false,
    });
  });
});
