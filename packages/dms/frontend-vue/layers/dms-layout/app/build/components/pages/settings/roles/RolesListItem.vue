<script setup lang="ts">
import { tv } from "#dms-ui/app/entries/utils/tv";

interface RolesListItemProps {
  name: string;
  isActive: boolean;
  memberCount: number;
  /** Share of the permission tree the role grants, in percent. */
  coverage: number;
  summary: string;
  inviteCount?: number;
  /** The Owner entry: every permission, not editable. */
  isLocked?: boolean;
  /** A role being created, not saved yet. */
  isDraft?: boolean;
}

const props = withDefaults(defineProps<RolesListItemProps>(), {
  inviteCount: 0,
  isLocked: false,
  isDraft: false,
});

const emit = defineEmits<{ select: [] }>();
const { t } = useI18n();

const theme = tv({
  slots: {
    root: "relative grid grid-cols-[minmax(0,1fr)_auto] items-stretch gap-x-2.5 gap-y-1.5 rounded-none border-t-thin border-muted py-3 ps-4 pe-3.5 first:border-t-0",
    name: "flex min-w-0 items-center gap-1.75 text-md font-semibold text-highlighted",
    members:
      "flex items-center gap-1.5 font-label text-2xs font-medium text-muted",
    sum: "col-span-full flex items-center gap-2 font-label text-2xs font-medium text-dimmed",
  },
  variants: {
    isActive: {
      true: {
        root: "bg-(--dms-accent-tint) before:absolute before:inset-y-0 before:start-0 before:w-0.5 before:bg-(--dms-accent) hover:bg-(--dms-accent-tint)",
      },
    },
    isEmpty: { true: { members: "text-dimmed" } },
    isDraft: { true: { name: "italic text-muted" } },
  },
});

const ui = computed(() =>
  theme({
    isActive: props.isActive,
    isEmpty: props.memberCount === 0,
    isDraft: props.isDraft,
  }),
);
</script>

<template>
  <DmsRowButton
    role="option"
    :aria-selected="props.isActive"
    :class="ui.root()"
    @click="emit('select')"
  >
    <span :class="ui.name()">
      <span class="truncate">{{ props.name }}</span>
      <UIcon
        v-if="props.isLocked"
        name="i-ph-lock-simple"
        class="text-dimmed size-3.5 shrink-0"
      />
      <UBadge
        v-if="props.inviteCount > 0"
        size="sm"
        color="neutral"
        variant="subtle"
        :label="t('page.settings.roles.editor.invites', props.inviteCount)"
      />
    </span>
    <span v-if="!props.isDraft" :class="ui.members()">
      <slot name="avatars" />
      {{ props.memberCount }}
    </span>
    <span :class="ui.sum()">
      <DmsMeterBar
        as="span"
        size="xs"
        class="flex-1"
        :value="props.coverage"
        :tone="props.isLocked ? 'soft' : 'primary'"
      />
      {{ props.summary }}
    </span>
  </DmsRowButton>
</template>
