<script setup lang="ts" generic="Item">
import { useSortable } from "@vueuse/integrations/useSortable";
import { type VNode, ref, watch } from "vue";

export interface SortableListChange<Item> {
  added?: { element: Item; newIndex: number };
  removed?: { element: Item; oldIndex: number };
  moved?: { element: Item; oldIndex: number; newIndex: number };
}

/**
 * The items, in order: a new array after each drop. SortableJS moves the dragged
 * element in the DOM itself, but Vue owns these elements: each drop puts the
 * element back where it was and replaces the list, from which Vue renders the
 * new order.
 */
const list = defineModel<Item[]>("list", { required: true });

const props = defineProps<{
  /** A stable key of an item: Vue keeps each element with its item. */
  itemKey: (item: Item) => PropertyKey | undefined;
  /** Lists sharing a group exchange items. */
  group?: string;
  disabled?: boolean;
  /** Only an item grabbed by an element matching this selector moves. */
  handle?: string;
  /** Items matching this selector stay in place. */
  filter?: string;
  /** Class of the slot the dragged item will land in: faded by default. */
  ghostClass?: string;
  /**
   * Class of the copy of the item that follows the pointer: a page element,
   * not the browser's drag image, so the page's styles apply to it. By
   * default an opaque copy lifted on an accent ring.
   */
  dragClass?: string;
}>();

const emit = defineEmits<{
  /** What happened to this list: `moved` within it, `added` from another one, `removed` to another one. */
  change: [change: SortableListChange<Item>];
}>();

defineSlots<{
  item(props: { element: Item; index: number }): VNode | VNode[];
}>();

/** What this list reads of SortableJS's events. */
interface SortableEvent {
  item: HTMLElement;
  oldIndex?: number;
  newIndex?: number;
}

const draggedKey = () => props.group ?? "";

const root = ref<HTMLElement | null>(null);

/**
 * Where the dragged element stood. Next to the node that followed it, not at
 * an index: Vue removes an item by the markers around it, which an index
 * among the elements does not see.
 */
let origin: { parent: Node; next: Node | null } | undefined;

/** Put the element SortableJS moved back where Vue rendered it. */
function restore(item: HTMLElement) {
  if (origin) origin.parent.insertBefore(item, origin.next);
}

/** The item this group is dragging. */
function draggedItem(): Item | undefined {
  // SAFETY: Holds while only onStart writes sharedDragged, under its list's group, with an element of that list, and lists of one group hold the same Item type: the group prop is the contract that makes them exchange items.
  return sharedDragged.get(draggedKey()) as Item | undefined;
}

/**
 * `list` without the dragged item, and that item where the list holds it now:
 * the list may have been replaced since the drag started.
 */
function withoutDragged(): { next: Item[]; element: Item } | undefined {
  const dragged = draggedItem();
  if (dragged === undefined) return undefined;
  const key = props.itemKey(dragged);
  const next = [...list.value];
  const index = next.findIndex((item) => props.itemKey(item) === key);
  const [element] = index < 0 ? [] : next.splice(index, 1);
  return element === undefined ? undefined : { next, element };
}

const { option } = useSortable(root, list, {
  group: props.group,
  disabled: props.disabled,
  handle: props.handle,
  filter: props.filter,

  preventOnFilter: false,
  forceFallback: true,
  fallbackOnBody: true,
  fallbackTolerance: 4,
  ghostClass: props.ghostClass ?? "dms-sortable-ghost",
  dragClass: props.dragClass ?? "dms-sortable-drag",
  onStart: (event: SortableEvent) => {
    const { parentNode, nextSibling } = event.item;
    origin = parentNode ? { parent: parentNode, next: nextSibling } : undefined;
    const element = list.value[event.oldIndex ?? -1];
    if (element !== undefined) sharedDragged.set(draggedKey(), element);
  },
  onUpdate: (event: SortableEvent) => {
    const { oldIndex, newIndex } = event;
    if (oldIndex === undefined || newIndex === undefined) return;
    const rest = withoutDragged();
    if (!rest) {
      event.item.remove();
      return;
    }
    restore(event.item);
    const { next, element } = rest;
    next.splice(newIndex, 0, element);
    list.value = next;
    emit("change", { moved: { element, oldIndex, newIndex } });
  },
  onAdd: (event: SortableEvent) => {
    const element = draggedItem();
    const { newIndex } = event;
    if (element === undefined || newIndex === undefined) return;

    event.item.remove();
    const next = [...list.value];
    next.splice(newIndex, 0, element);
    list.value = next;
    emit("change", { added: { element, newIndex } });
  },
  onRemove: (event: SortableEvent) => {
    const { oldIndex } = event;
    const rest = withoutDragged();
    if (oldIndex === undefined || !rest) return;
    restore(event.item);
    const { next, element } = rest;
    list.value = next;
    emit("change", { removed: { element, oldIndex } });
  },
  onEnd: () => {
    origin = undefined;
    sharedDragged.delete(draggedKey());
  },
});

watch(
  () => props.disabled,
  (disabled) => option("disabled", disabled),
);
</script>

<script lang="ts">
const sharedDragged = new Map<string, unknown>();
</script>

<template>
  <div ref="root">
    <template v-for="(element, index) in list" :key="itemKey(element)">
      <slot name="item" :element="element" :index="index" />
    </template>
  </div>
</template>

<style>
.dms-sortable-ghost {
  opacity: 0.35;
}
.dms-sortable-drag {
  opacity: 1 !important;
  border-radius: var(--radius-sm);
  background: var(--ui-bg);
  box-shadow: var(--shadow-lg);
  outline: 1px solid var(--ui-primary);
}
</style>
