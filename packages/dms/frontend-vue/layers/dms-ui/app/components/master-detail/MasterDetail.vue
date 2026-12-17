<script setup lang="ts">
import type { VNode } from "vue";
import { tv } from "../../build/utils/tv";
import { LABEL_MARKER_CLASS } from "../../build/utils/eyebrow";
import { DMS_CARD } from "../../build/atoms/card";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";

interface MdItem {
  value: string | number;
  label: string;
  sublabel?: string;
  icon?: string;
}

defineProps<{
  items: MdItem[];
  listLabel?: string;
}>();

const selected = defineModel<string | number>();

defineSlots<{
  default?: (props: { selected: string | number | undefined }) => VNode[];
}>();

const cardUi = atomTheme("card", DMS_CARD)();

const theme = tv({
  slots: {
    root: "@container",
    layout:
      "grid grid-cols-1 items-start gap-5 @5xl:grid-cols-[380px_minmax(0,1fr)]",
    list: "p-2",
    listLabel: `${LABEL_MARKER_CLASS} text-dimmed px-2.5 pt-2.5 pb-1 font-label text-3xs tracking-widest uppercase`,
    items: "flex flex-col gap-1.5",
    item: "items-start gap-3 rounded-md border-thin border-transparent px-3.5 py-3 text-left transition-colors",
    itemIcon: "grid size-6.5 shrink-0 place-items-center",
    icon: "size-4.5",
    itemText: "min-w-0",
    itemLabel: "text-highlighted block text-sm font-semibold",
    itemSublabel: "text-muted mt-0.5 block truncate text-xs",
    detail: "overflow-hidden",
  },
  variants: {
    selected: {
      true: {
        item: "bg-primary/10 hover:bg-primary/10",
        itemIcon: "text-primary",
      },
      false: { item: "hover:bg-elevated", itemIcon: "text-toned" },
    },
  },
});
const masterDetail = atomTheme("masterDetail", theme);
const ui = masterDetail();
const itemUi = (item: MdItem) =>
  masterDetail({ selected: selected.value === item.value });
</script>

<template>
  <div :class="ui.root()" v-bind="atomMarker({ masterDetail: 'default' })">
    <div :class="ui.layout()">
      <!-- List pane -->
      <div
        :class="cardUi.root({ class: ui.list() })"
        v-bind="atomMarker({ card: 'default' })"
      >
        <p v-if="listLabel" :class="ui.listLabel()">
          {{ listLabel }}
        </p>
        <ul :class="ui.items()">
          <li v-for="item in items" :key="item.value">
            <DmsRowButton
              :class="itemUi(item).item()"
              @click="selected = item.value"
            >
              <span v-if="item.icon" :class="itemUi(item).itemIcon()">
                <UIcon
                  :name="item.icon"
                  :class="ui.icon()"
                  :aria-hidden="true"
                />
              </span>
              <span :class="ui.itemText()">
                <span :class="ui.itemLabel()">
                  {{ item.label }}
                </span>
                <span v-if="item.sublabel" :class="ui.itemSublabel()">
                  {{ item.sublabel }}
                </span>
              </span>
            </DmsRowButton>
          </li>
        </ul>
      </div>

      <!-- Detail pane -->
      <div
        :class="cardUi.root({ class: ui.detail() })"
        v-bind="atomMarker({ card: 'default' })"
      >
        <slot :selected="selected" />
      </div>
    </div>
  </div>
</template>
