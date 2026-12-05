<script setup lang="ts">
import { monoBadge } from "#dms-ui/app/entries/utils/atoms";
import type { UserNotification } from "../../../../../composables/notification/useNotifications";
import {
  MODULE_TAG_CLASS,
  type NotificationSourceTag,
  SOURCE_TAG_CLASS,
  formatNotificationFullTime,
  localizeNotificationParams,
  resolveNotificationTone,
} from "./notificationDisplay";

interface NotificationInboxItemProps {
  notification: UserNotification;
  time: string;
  source?: NotificationSourceTag;
}

const props = defineProps<NotificationInboxItemProps>();
const emit = defineEmits<{
  open: [];
  toggleRead: [];
  delete: [];
}>();
const { t, locale } = useI18n();
const { processI18n } = useTranslation();

const isUnread = computed(() => !props.notification.isRead);
const params = computed(() =>
  localizeNotificationParams(props.notification.params, t),
);
const iconWellTone = computed(() => {
  const tone = resolveNotificationTone(props.notification);
  return tone === "neutral" ? "muted" : tone;
});
const fullTime = computed(() =>
  formatNotificationFullTime(props.notification.createdAt, locale.value),
);
const readToggleLabel = computed(() =>
  isUnread.value
    ? t("page.settings.notifications.mark_read")
    : t("page.settings.notifications.mark_unread"),
);

const actionLabelUi = {
  label:
    "hidden sm:inline sm:opacity-0 sm:transition-opacity sm:duration-150 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100",
};

const sourceTag = monoBadge("tag", SOURCE_TAG_CLASS);
</script>

<template>
  <DmsListRow
    as="article"
    size="sm"
    marker="leading"
    mono
    interactive
    :unread="isUnread"
    :unread-label="t('page.settings.notifications.unread')"
    :icon="props.notification.icon"
    :tone="iconWellTone"
    class="group relative cursor-pointer focus-within:inset-ring-2 focus-within:inset-ring-(--dms-accent-line) max-sm:grid-cols-1 max-sm:gap-y-1.5"
    @click="emit('open')"
  >
    <UButton
      type="button"
      color="neutral"
      variant="link"
      class="block text-start font-[inherit] text-[length:inherit] text-inherit no-underline outline-none hover:text-inherit hover:no-underline focus-visible:text-inherit active:scale-100"
      @click.stop="emit('open')"
    >
      {{ processI18n(props.notification.title ?? "", params) }}
    </UButton>
    <template #description>
      {{ processI18n(props.notification.description ?? "", params) }}
    </template>
    <template #meta>
      <time :datetime="props.notification.createdAt" :title="fullTime">
        {{ props.time }}
      </time>
      <span
        v-if="props.source"
        v-bind="sourceTag"
        :class="[props.source.isModule && MODULE_TAG_CLASS]"
      >
        {{ props.source.label }}
      </span>
    </template>
    <template #trailing>
      <!-- Phones: the actions drop under the text, end-aligned, instead of
           taking a column from it (the row is one column there). -->
      <div
        class="flex items-center gap-1 opacity-55 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 max-sm:ms-auto"
        @click.stop
      >
        <UButton
          :icon="isUnread ? 'i-ph-check' : 'i-ph-envelope-simple'"
          :label="readToggleLabel"
          :aria-label="readToggleLabel"
          :title="readToggleLabel"
          color="neutral"
          variant="ghost"
          size="xs"
          :ui="actionLabelUi"
          class="group-focus-within:ring-accented group-hover:ring-accented group-focus-within:ring group-hover:ring"
          @click="emit('toggleRead')"
        />
        <UButton
          icon="i-ph-trash"
          :label="t('page.settings.notifications.delete')"
          :aria-label="t('page.settings.notifications.delete_one')"
          :title="t('page.settings.notifications.delete')"
          color="neutral"
          variant="ghost"
          size="xs"
          :ui="actionLabelUi"
          class="group-focus-within:text-error group-hover:text-error"
          @click="emit('delete')"
        />
      </div>
    </template>
  </DmsListRow>
</template>
