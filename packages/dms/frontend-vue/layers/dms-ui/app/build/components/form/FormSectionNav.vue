<script setup lang="ts">
import { computed, useId } from "vue";
import { tv } from "../../utils/tv";
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import {
  type FormSectionLayout,
  type FormSectionNavGroup,
  type FormSectionState,
  groupSectionsForNav,
} from "../../composables/form/formSections";

type FormSectionNavVariant = "list" | "chips";

interface FormSectionNavProps {
  sections: FormSectionLayout[];
  states: Record<string, FormSectionState>;
  activeId?: string;
  /** `list`: the side column; `chips`: a row above the sections. */
  variant: FormSectionNavVariant;
  /** DOM id of a section's card, which its entry links to. */
  anchorId: (sectionId: string) => string;
}

const props = defineProps<FormSectionNavProps>();
const emit = defineEmits<{ select: [sectionId: string] }>();
const { t } = useI18n();
const { processI18n } = useTranslation();

/**
 * How the entries are laid out: the side list, the row of chips, or the
 * chips cut into labelled runs once a section names a `navGroup`.
 */
type FormSectionNavLayout = FormSectionNavVariant | "chipGroups";

const theme = tv({
  slots: {
    root: "",
    group: "",
    groupLabel: "",
    list: "",
    item: "",
    icon: "size-4 shrink-0",
    label: "truncate",
    invalid:
      "text-error ms-auto inline-flex items-center gap-1 font-label text-2xs",
    invalidDot: "bg-error size-1.5 rounded-pill",
    dirty: "bg-warning ms-auto size-1.5 shrink-0 rounded-pill",
  },
  variants: {
    layout: {
      list: {
        root: "flex flex-col gap-4",
        group: "grid gap-1",
        groupLabel: "px-2.5",
        list: "flex flex-col gap-0.5",
      },
      chips: {
        group: "contents",
        list: "flex gap-1.5 overflow-x-auto pb-1",
      },
      chipGroups: {
        root: "flex flex-wrap items-center gap-x-5 gap-y-2.5",
        group: "flex flex-wrap items-center gap-x-2 gap-y-1.5",
        groupLabel: "shrink-0",
        list: "flex flex-wrap gap-1.5",
      },
    },
    variant: {
      list: {
        item: "text-muted hover:bg-elevated/60 hover:text-default flex h-8 items-center gap-2.5 rounded-md px-2.5 text-md",
      },
      chips: {
        item: "border-default text-muted hover:text-default flex h-7 shrink-0 items-center gap-1.5 rounded-pill border-thin px-3 text-xs",
      },
    },
    active: { true: "" },
  },
  compoundVariants: [
    {
      variant: "list",
      active: true,
      class: {
        item: "bg-elevated relative font-semibold before:absolute before:inset-y-0 before:start-0 before:w-0.5 before:bg-primary",
      },
    },
    { variant: "chips", active: true, class: { item: "bg-elevated" } },
  ],
});
const formSectionNav = atomTheme("formSectionNav", theme);

const groupIdPrefix = useId();
const groups = computed<FormSectionNavGroup[]>(() =>
  groupSectionsForNav(props.sections),
);
const layout = computed<FormSectionNavLayout>(() =>
  props.variant === "chips" && groups.value.some((group) => group.label)
    ? "chipGroups"
    : props.variant,
);
const ui = computed(() =>
  formSectionNav({ layout: layout.value, variant: props.variant }),
);
const itemClass = (sectionId: string) =>
  formSectionNav({
    variant: props.variant,
    active: sectionId === props.activeId,
  }).item();

function groupHeadingId(index: number): string {
  return `${groupIdPrefix}-group-${index}`;
}

function stateLabel(state: FormSectionState | undefined): string | undefined {
  if (state?.invalidCount) {
    const count = state.invalidCount;
    return t("dms.form.sections.invalid", { count }, count);
  }
  return state?.dirty ? t("dms.form.sections.changed") : undefined;
}

function onSelect(event: MouseEvent, sectionId: string): void {
  event.preventDefault();
  emit("select", sectionId);
}
</script>

<template>
  <nav
    :aria-label="t('dms.form.sections.nav')"
    :class="ui.root()"
    v-bind="atomMarker({ formSectionNav: props.variant })"
  >
    <div
      v-for="(group, groupIndex) in groups"
      :key="group.sections[0]?.id ?? groupIndex"
      :class="ui.group()"
    >
      <DmsEyebrowLabel
        v-if="group.label"
        :id="groupHeadingId(groupIndex)"
        :label="processI18n(group.label)"
        :class="ui.groupLabel()"
      />
      <ul
        :class="ui.list()"
        :aria-labelledby="group.label ? groupHeadingId(groupIndex) : undefined"
      >
        <li v-for="section in group.sections" :key="section.id">
          <ULink
            raw
            external
            :href="`#${props.anchorId(section.id)}`"
            :class="itemClass(section.id)"
            :aria-current="
              section.id === props.activeId ? 'location' : undefined
            "
            @click="onSelect($event, section.id)"
          >
            <UIcon
              v-if="section.icon && props.variant === 'list'"
              :name="section.icon"
              :class="ui.icon()"
            />
            <span :class="ui.label()">{{ processI18n(section.label) }}</span>
            <!-- Read by its sr-only label below, not twice. -->
            <span
              v-if="props.states[section.id]?.invalidCount"
              :class="ui.invalid()"
              aria-hidden="true"
            >
              <span :class="ui.invalidDot()" aria-hidden="true" />
              {{ props.states[section.id]?.invalidCount }}
            </span>
            <span
              v-else-if="props.states[section.id]?.dirty"
              :class="ui.dirty()"
              aria-hidden="true"
            />
            <span v-if="stateLabel(props.states[section.id])" class="sr-only">
              {{ stateLabel(props.states[section.id]) }}
            </span>
          </ULink>
        </li>
      </ul>
    </div>
  </nav>
</template>
