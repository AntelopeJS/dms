<script setup lang="ts">
import { type HTMLAttributes, type Slot, computed, normalizeClass } from "vue";
import { tv } from "tailwind-variants";
import { atomTheme } from "../../build/atoms/themeOverride";

interface RadioRowProps {
  /** What the group's model holds once this row is picked. */
  value: string | number;
  /** The radio group the row belongs to: rows sharing a name share one arrow-key walk. */
  name?: string;
  /** Takes no pick and dims the row. */
  disabled?: boolean;
  /** Classes merged over the root's, a conflicting one replacing the root's own. */
  class?: HTMLAttributes["class"];
}

interface RadioRowSlots {
  /** Content above the row, inside the frame (a preview). */
  media?: () => ReturnType<Slot>;
  /** Before the text: an icon or an avatar. */
  leading?: () => ReturnType<Slot>;
  /** The row's title. */
  label?: () => ReturnType<Slot>;
  /** A muted line under the title. */
  description?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<RadioRowProps>(), {
  name: undefined,
  disabled: false,
  class: undefined,
});
const model = defineModel<string | number>();
const slots = defineSlots<RadioRowSlots>();

const theme = tv({
  slots: {
    root: "group flex cursor-pointer flex-col gap-3 rounded-lg border p-2.5 pb-3 transition has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2",
    input: "sr-only",
    row: "flex items-center gap-2.5 px-1",
    leading: "text-muted flex shrink-0 items-center",
    text: "min-w-0 flex-1",
    label: "text-md text-highlighted font-semibold",
    description: "text-muted text-xs leading-snug text-pretty",
    indicator:
      "grid size-4 shrink-0 place-items-center rounded-full ring-1 ring-(--ui-border-accented) ring-inset",
    dot: "size-1.5 rounded-full bg-(--dms-accent-on-fill)",
  },
  variants: {
    checked: {
      true: {
        root: "border-primary bg-(--ui-bg) shadow-(--dms-halo-accent)",
        leading: "text-primary",
        indicator: "bg-(--dms-accent-fill) ring-(--dms-accent-fill)",
      },
      false: {
        root: "border-default bg-(--dms-bg-muted) hover:border-accented",
      },
    },
    disabled: {
      true: { root: "cursor-not-allowed opacity-50 hover:border-default" },
    },
  },
});

const radioRow = atomTheme("radioRow", theme);
const checked = computed(() => model.value === props.value);
const ui = computed(() =>
  radioRow({ checked: checked.value, disabled: props.disabled }),
);

/**
 * Cancels the native toggle and takes the pick in a later task, once the
 * browser has restored the group of the cancelled click, so the radios change
 * only when the model does.
 */
function pick(event: MouseEvent) {
  event.preventDefault();
  setTimeout(() => {
    model.value = props.value;
  });
}
</script>

<template>
  <label
    :class="ui.root({ class: normalizeClass(props.class) })"
    data-dms-atom="radioRow"
  >
    <input
      type="radio"
      :name="name"
      :value="value"
      :checked="checked"
      :disabled="disabled"
      :class="ui.input()"
      data-dms-atom="radioRow"
      @click="pick"
    />
    <slot name="media" />
    <div :class="ui.row()">
      <span v-if="slots.leading" :class="ui.leading()">
        <slot name="leading" />
      </span>
      <div :class="ui.text()">
        <div :class="ui.label()"><slot name="label" /></div>
        <div v-if="slots.description" :class="ui.description()">
          <slot name="description" />
        </div>
      </div>
      <span :class="ui.indicator()" aria-hidden="true">
        <span v-if="checked" :class="ui.dot()" />
      </span>
    </div>
  </label>
</template>
