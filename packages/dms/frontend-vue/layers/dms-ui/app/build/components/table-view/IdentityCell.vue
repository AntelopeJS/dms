<script setup lang="ts">
import { computed, watch } from "vue";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import { useFileReadUrls } from "../../../composables/useFileReadUrls";
import { labelInitials } from "../../utils/initials";

/**
 * The `identity` cell of a table: an avatar (or an icon tile), a name with an
 * optional "You" tag and status badges, and a secondary line (an address).
 * A row without a name may stand as a muted `emptyLabel` and an `emptyIcon`
 * tile ("Automatic" and a robot). Rendered by the `identity` data type, which
 * reads the extras off the row.
 */
interface IdentityCellBadge {
  label: string;
  /** Badge color (Nuxt UI color name). Defaults to `neutral`. */
  color?: string;
}

interface IdentityCellProps {
  /** Main line; the subtitle takes its place when empty. */
  title?: string;
  /** Secondary line under the title. */
  subtitle?: string;
  /** Text classes of the secondary line (its tone). */
  subtitleClass?: string;
  /** Image value (`{ key }`, resolved through the file API) or a URL. */
  avatar?: { key: string; alt?: string } | string | null;
  /**
   * `circle` crops the avatar round; `square` draws it whole in the icon's
   * rounded tile, so a wide logo keeps its edges.
   */
  avatarFrame?: "circle" | "square";
  /** Icon drawn in a tile instead of an avatar. */
  icon?: string;
  /** User id the row stands for: the signed-in user's row gets `selfLabel`. */
  selfId?: string;
  /** Tag of the signed-in user's row. */
  selfLabel?: string;
  /** Badges after the title. */
  badges?: IdentityCellBadge[];
  /** Storage the avatar's file key lives in. */
  storage?: string;
  /** Name drawn, muted, when there is no title. */
  emptyLabel?: string;
  /** Icon tile drawn when there is no title; `icon` otherwise. */
  emptyIcon?: string;
}

const props = withDefaults(defineProps<IdentityCellProps>(), {
  title: "",
  subtitle: "",
  subtitleClass: "text-dimmed",
  avatar: null,
  avatarFrame: "circle",
  icon: undefined,
  selfId: undefined,
  selfLabel: undefined,
  badges: () => [],
  storage: undefined,
  emptyLabel: undefined,
  emptyIcon: undefined,
});

const { user } = useCurrentUser();
const { getUrl, resolve } = useFileReadUrls(props.storage);

const isEmpty = computed(
  () => !props.title && !!(props.emptyLabel || props.emptyIcon),
);
const label = computed(() => props.title || props.subtitle);
const name = computed(() =>
  isEmpty.value && props.emptyLabel ? props.emptyLabel : label.value,
);
const tileIcon = computed(() =>
  isEmpty.value ? (props.emptyIcon ?? props.icon) : props.icon,
);

const hasSubtitleLine = computed(
  () =>
    !!props.subtitle &&
    (!!props.title || (isEmpty.value && !!props.emptyLabel)),
);
const isSelf = computed(
  () => !!props.selfId && props.selfId === user.value?._id,
);

const avatarKey = computed(() =>
  props.avatar && isObject(props.avatar) ? props.avatar.key : null,
);
watch(avatarKey, (key) => key && resolve(key), { immediate: true });

const avatarSrc = computed(() => {
  if (isString(props.avatar)) return props.avatar || undefined;
  return avatarKey.value ? getUrl(avatarKey.value) : undefined;
});

const initials = computed(() => labelInitials(label.value));

const SQUARE_FRAME = {
  root: "rounded-md bg-accented bg-none",
  image: "object-contain",
  fallback: "font-sans font-semibold text-toned",
};
</script>

<template>
  <!-- In a narrow column the badges give way first (down to a readable
    ellipsis, the full label in their tooltip), then the name. -->
  <div class="flex min-w-0 items-center gap-2.5">
    <span
      v-if="tileIcon"
      class="bg-accented text-toned grid size-7 shrink-0 place-items-center rounded-md"
    >
      <UIcon :name="tileIcon" class="size-3.5" />
    </span>
    <UAvatar
      v-else
      :src="avatarSrc"
      :alt="label"
      :text="initials"
      size="sm"
      :ui="props.avatarFrame === 'square' ? SQUARE_FRAME : undefined"
      class="shrink-0"
    />
    <div class="min-w-0">
      <span
        class="flex min-w-0 items-center gap-1.5 leading-tight"
        :class="isEmpty ? 'text-muted' : 'text-highlighted font-semibold'"
      >
        <span class="truncate" :title="name">{{ name }}</span>
        <span
          v-if="isSelf && props.selfLabel"
          class="dms-atom--label text-dimmed text-3xs font-label shrink-0 font-semibold tracking-wider uppercase"
        >
          {{ props.selfLabel }}
        </span>
        <UBadge
          v-for="badge in props.badges"
          :key="badge.label"
          :color="badge.color ?? 'neutral'"
          variant="soft"
          size="sm"
          :label="badge.label"
          :title="badge.label"
          :ui="{ label: 'truncate' }"
          class="min-w-16 shrink-[3]"
        />
      </span>
      <span
        v-if="hasSubtitleLine"
        class="block truncate text-xs leading-tight"
        :class="props.subtitleClass"
        :title="props.subtitle"
      >
        {{ props.subtitle }}
      </span>
    </div>
  </div>
</template>
