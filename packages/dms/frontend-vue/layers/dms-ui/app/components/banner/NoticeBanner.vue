<script setup lang="ts">
import { type Slot, computed } from "vue";
import type { IconWellSize } from "../icon-well/IconWell.vue";
import {
  BANNER_TONE_ICONS,
  type BannerTone,
} from "../../utils/bannerToneIcons";

type BannerSize = "sm" | "md";

interface BannerProps {
  title?: string;
  description?: string;
  /** Defaults to the tone's icon. */
  icon?: string;
  /** Colour of the wash and the icon well. */
  tone?: BannerTone;
  /** "sm" is the compact one-line banner: title and description inline. */
  size?: BannerSize;
  /** Adds a close button; the banner emits `dismiss` when it is pressed. */
  dismissible?: boolean;
}

interface BannerEmits {
  (e: "dismiss"): void;
}

interface BannerSlots {
  /** Rich description body (overrides the `description` prop). */
  description?: () => ReturnType<Slot>;
  /** Optional inset command/CLI box rendered under the description. */
  cli?: () => ReturnType<Slot>;
  /** Right-aligned actions, vertically centred. */
  actions?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<BannerProps>(), {
  title: undefined,
  description: undefined,
  icon: undefined,
  tone: "warning",
  size: "md",
  dismissible: false,
});

const emit = defineEmits<BannerEmits>();
const slots = defineSlots<BannerSlots>();

const SURFACE: Record<BannerTone, string> = {
  warning: "border-warning/40 bg-(image:--dms-notice-warning-image)",
  info: "border-info/40 bg-(image:--dms-notice-info-image)",
  primary: "border-primary/40 bg-(image:--dms-notice-primary-image)",
  success: "border-success/40 bg-(image:--dms-notice-success-image)",
  error: "border-error/40 bg-(image:--dms-notice-error-image)",
};

const SIZE_ROOT: Record<BannerSize, string> = {
  md: "gap-3.5 rounded-(--dms-radius-card) px-4 py-3.5",
  sm: "gap-2.5 rounded-lg px-3 py-2",
};

const SIZE_WELL: Record<BannerSize, IconWellSize> = {
  md: "xl",
  sm: "2xs",
};

const SIZE_WRAPPER: Record<BannerSize, string> = {
  md: "min-w-0",
  sm: "min-w-0 flex-row flex-wrap items-baseline gap-x-2",
};

const SIZE_DESCRIPTION: Record<BannerSize, string> = {
  md: "mt-0.5",
  sm: "mt-0",
};

const DISMISS_BUTTON = {
  size: "xs",
  color: "neutral",
  variant: "ghost",
} as const;

const alertUi = computed(() => ({
  root: `items-center border-thin ring-0 bg-default max-sm:flex-wrap ${SIZE_ROOT[props.size]} ${SURFACE[props.tone]}`,
  wrapper: SIZE_WRAPPER[props.size],
  title: "text-highlighted text-sm font-semibold",
  description: `text-muted text-md leading-relaxed ${SIZE_DESCRIPTION[props.size]}`,
  actions: `items-center gap-2 mt-0 ${slots.actions ? "max-sm:basis-full max-sm:flex-wrap" : ""}`,
}));

const leadingIcon = computed(() => props.icon ?? BANNER_TONE_ICONS[props.tone]);

function onOpenChange(open: boolean) {
  if (!open) emit("dismiss");
}
</script>

<template>
  <UAlert
    color="neutral"
    variant="soft"
    orientation="horizontal"
    :title="title"
    :description="description"
    :close="dismissible ? DISMISS_BUTTON : false"
    :ui="alertUi"
    @update:open="onOpenChange"
  >
    <template #leading>
      <DmsIconWell :icon="leadingIcon" :tone="tone" :size="SIZE_WELL[size]" />
    </template>

    <template v-if="slots.description || slots.cli" #description>
      <slot name="description">{{ description }}</slot>
      <div v-if="slots.cli" class="mt-2.5">
        <slot name="cli" />
      </div>
    </template>

    <template v-if="slots.actions" #actions>
      <slot name="actions" />
    </template>
  </UAlert>
</template>
