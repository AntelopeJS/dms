<script setup lang="ts">
import {
  type HTMLAttributes,
  type Slot,
  computed,
  normalizeClass,
  useTemplateRef,
} from "vue";
import { tv } from "../../build/utils/tv";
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
  /** Content above the row, inside the frame (a preview). An interactive element in it (a button, a link, a `[role=button]` or a `[tabindex]` element) takes its own click; a click elsewhere picks the row. */
  media?: () => ReturnType<Slot>;
  /** Before the text: an icon or an avatar. An interactive element here takes its own click. */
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
const inputRef = useTemplateRef<HTMLInputElement>("input");
const model = defineModel<string | number>();
const slots = defineSlots<RadioRowSlots>();

const theme = tv({
  slots: {
    root: "group relative flex cursor-pointer flex-col gap-3 rounded-lg border-thin p-2.5 pb-3 transition has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2",
    input:
      "absolute inset-0 m-0 size-full cursor-[inherit] appearance-none opacity-0",
    media:
      "[&_:is(a,button,[role=button],input,select,textarea,[tabindex])]:relative",
    row: "flex items-center gap-2.5 px-1 [&_:is(a,button,[role=button],input,select,textarea,[tabindex])]:relative",
    leading: "text-muted flex shrink-0 items-center",
    text: "min-w-0 flex-1",
    label: "text-md text-highlighted font-semibold",
    description: "text-muted text-xs leading-snug text-pretty",
    indicator:
      "grid size-4 shrink-0 place-items-center rounded-pill ring-1 ring-(--ui-border-accented) ring-inset",
    dot: "size-1.5 rounded-pill bg-(--dms-accent-on-fill)",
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

const INTERACTIVE = "a,button,[role=button],input,select,textarea,[tabindex]";
const NATIVE_INTERACTIVE = "a,button,input,select,textarea";

const radioRow = atomTheme("radioRow", theme);
const checked = computed(() => model.value === props.value);
const ui = computed(() =>
  radioRow({ checked: checked.value, disabled: props.disabled }),
);

/**
 * Takes the pick the moment the browser toggles the radio, so the native state
 * already reads as picked when a click returns. Once the parent has rendered,
 * every radio of the group is set back to its row's own state: a pick the
 * parent refused leaves the radios as the model says.
 */
function pick(event: Event) {
  const input = event.currentTarget;
  model.value = props.value;
  if (!(input instanceof HTMLInputElement)) return;
  setTimeout(() => {
    for (const radio of groupOf(input)) {
      radio.checked = radio.dataset.dmsChecked === "true";
    }
  });
}

/**
 * Keeps the label's activation from picking the row when the click came from a
 * non-native control of a slot (`[role=button]`, `[tabindex]`). A native
 * control already stops the label and keeps its own default action, so it is
 * left alone, and so is the click the label sends to the radio itself.
 */
function keepSlotControlClick(event: MouseEvent) {
  const { target, currentTarget } = event;
  if (!(target instanceof Element) || !(currentTarget instanceof Element)) {
    return;
  }
  if (target === inputRef.value) return;
  let custom = false;
  for (
    let node: Element | null = target;
    node && node !== currentTarget;
    node = node.parentElement
  ) {
    if (node.matches(NATIVE_INTERACTIVE)) return;
    if (node.matches(INTERACTIVE)) custom = true;
  }
  if (custom) event.preventDefault();
}

function groupOf(input: HTMLInputElement): HTMLInputElement[] {
  if (!input.name) return [input];
  const scope = input.form ?? input.getRootNode();
  if (!(scope instanceof Document || scope instanceof Element)) return [input];
  return [
    ...scope.querySelectorAll<HTMLInputElement>(
      "input[type=radio][data-dms-checked]",
    ),
  ].filter((radio) => radio.name === input.name && radio.form === input.form);
}
</script>

<template>
  <label
    :class="ui.root({ class: normalizeClass(props.class) })"
    data-dms-atom="radioRow"
    @click="keepSlotControlClick"
  >
    <input
      ref="input"
      type="radio"
      :name="name"
      :value="value"
      :checked="checked"
      :disabled="disabled"
      :class="ui.input()"
      :data-dms-checked="checked"
      data-dms-atom="radioRow"
      @change="pick"
    />
    <div v-if="slots.media" :class="ui.media()"><slot name="media" /></div>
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
