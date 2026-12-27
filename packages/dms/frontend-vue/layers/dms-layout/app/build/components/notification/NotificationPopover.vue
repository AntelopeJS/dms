<script setup lang="ts">
import { formatRelativeTime } from "#dms-core/app/utils/formatter";
import NotificationCard from "./NotificationCard.vue";
import { useNavBadges } from "#dms-ui/app/entries/composables/navigation/useNavBadges";
import { formatBadgeCount } from "./badgeCount";
import { settleWidgetRequest } from "./widgetRequest";
import { submittedUrlOf } from "../../utils/submittedUrl";
import {
  settledRenderedBellCounts,
  type UserNotification,
} from "../../../composables/notification/useNotifications";
import {
  formatNotificationFullTime,
  localizeNotificationParams,
  resolveNotificationTone,
} from "../pages/settings/notification/notificationDisplay";
import { DMS_TONE_SOLID, iconWellToneOf } from "#dms-ui/app/entries/utils/tone";
import DmsRowSkeleton from "#dms-ui/app/entries/components/skeleton/RowSkeleton";

const POPOVER_SKELETON_LINES = [
  "mt-0.75 mb-1.25 h-2.5 w-2/5",
  "my-1 h-2 w-11/12",
  "my-1 h-2 w-3/5",
  "mt-2 h-2 w-14",
];
const SKELETON_ROW_COUNT = 4;
const NOTIFICATIONS_SETTINGS_PAGE = "settings.user.notifications";

const { t, locale } = useI18n();
const { loggedIn } = useDmsUserSession();
const { processI18n } = useTranslation();
const {
  unreadCount,
  unreadTone,
  areCountsLoaded,
  notifications,
  hasMore,
  fetchBellCounts,
  fetchNotifications,
  markAsRead,
} = useNotifications();
const { setNavBadge } = useNavBadges();
const isOpen = ref(false);
const sentinel = ref<HTMLElement | null>(null);

const isListLoading = ref(false);

const { isLoadingMore, setupObserver, disconnectObserver } = useInfiniteScroll(
  sentinel,
  () => settleWidgetRequest(() => fetchNotifications()),
  hasMore,
);

const iconWellTone = (notification: UserNotification) =>
  iconWellToneOf(resolveNotificationTone(notification));

const paramsOf = (notification: UserNotification) =>
  localizeNotificationParams(notification.params, t);

const displayedCount = computed(() => formatBadgeCount(unreadCount.value));
const badgeToneClass = computed(
  () => DMS_TONE_SOLID[unreadTone.value ?? "neutral"],
);

watch([unreadCount, unreadTone], ([count, tone]) => {
  setNavBadge(
    NOTIFICATIONS_SETTINGS_PAGE,
    count > 0 ? formatBadgeCount(count) : "",
    tone,
  );
});

const refreshCounts = () =>
  settleWidgetRequest(fetchBellCounts, () => {
    unreadCount.value = 0;
    unreadTone.value = undefined;
  });

const handleFormSubmitSuccess = async (event: Event) => {
  if (submittedUrlOf(event)?.includes("/api/notification/")) {
    if (!isOpen.value) {
      await refreshCounts();
    }
  }
};

onMounted(async () => {
  if (!loggedIn.value) return;

  if (!areCountsLoaded.value) await settledRenderedBellCounts();
  if (!areCountsLoaded.value) await refreshCounts();

  window.addEventListener(FormEvents.SUBMIT_SUCCESS, handleFormSubmitSuccess);
});

onUnmounted(() => {
  disconnectObserver();

  window.removeEventListener(
    FormEvents.SUBMIT_SUCCESS,
    handleFormSubmitSuccess,
  );
});

let openings = 0;

watch(isOpen, async (isNowOpen) => {
  if (isNowOpen) {
    const opening = ++openings;
    isListLoading.value = true;
    await settleWidgetRequest(() => fetchNotifications(true));
    if (opening !== openings) return;
    isListLoading.value = false;
    await nextTick();
    setupObserver();
  } else {
    disconnectObserver();
  }
});

const handleNotificationClick = async (notification: UserNotification) => {
  isOpen.value = false;
  if (!notification.isRead) {
    await settleWidgetRequest(() => markAsRead(notification._id));
  }
  if (notification.linkTo) {
    await navigateDms(notification.linkTo);
  }
};

const goToNotifications = () => {
  isOpen.value = false;
  navigateDms("/settings/user/notifications");
};
</script>

<template>
  <UPopover
    v-model:open="isOpen"
    :ui="{ content: 'w-115 max-w-[calc(100vw-1rem)]' }"
    :content="{ align: 'end', collisionPadding: 8 }"
  >
    <UTooltip
      :text="$t('notification.dropdown.title')"
      :content="{ side: 'bottom', sideOffset: 6 }"
    >
      <UButton
        icon="i-ph-bell-light"
        :aria-label="$t('notification.dropdown.title')"
        variant="ghost"
        color="neutral"
        class="text-muted hover:text-highlighted data-[state=open]:text-highlighted relative h-8 py-0"
        :ui="{ leadingIcon: 'size-4.5' }"
      >
        <!-- Floats over the button's corner (nothing moves) and fades in
             (starting style) once the count, fetched after mount, is back. -->
        <span
          v-if="unreadCount > 0"
          data-bell-badge
          :class="badgeToneClass"
          class="text-3xs rounded-pill absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center px-1 leading-none font-semibold ring-2 ring-(--ui-bg-muted) transition-opacity duration-200 starting:opacity-0"
        >
          {{ displayedCount }}
        </span>
      </UButton>
    </UTooltip>

    <template #content>
      <div class="p-4">
        <div class="mb-2 flex items-center justify-between">
          <h3 class="text-highlighted text-sm font-semibold">
            {{ $t("notification.dropdown.title") }}
          </h3>
        </div>

        <USeparator class="-mx-4 mt-2 w-[calc(100%+2rem)]" />

        <div
          v-if="isListLoading && notifications.length === 0"
          aria-hidden="true"
          class="-mr-2 -ml-2 max-h-96 overflow-hidden"
        >
          <!-- The lines sit where a card's title, two lines of message and
            its time do. -->
          <DmsRowSkeleton
            v-for="n in SKELETON_ROW_COUNT"
            :key="n"
            class="p-4"
            well="size-10 rounded-[10px]"
            :lines="POPOVER_SKELETON_LINES"
            lines-class=""
          />
        </div>

        <div
          v-else-if="notifications.length === 0"
          class="text-dimmed py-6 text-center text-sm"
        >
          {{ $t("notification.dropdown.no_notifications") }}
        </div>

        <div
          v-else
          class="-mr-2 -ml-2 max-h-96 [scrollbar-width:none] overflow-y-auto [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          <NotificationCard
            v-for="notification in notifications"
            :key="notification._id"
            :clickable="true"
            mode="borderless"
            @click="handleNotificationClick(notification)"
          >
            <template #icon>
              <DmsIconWell
                :icon="notification.icon"
                :tone="iconWellTone(notification)"
                size="xl"
              />
            </template>

            <template #title>
              <div class="text-highlighted mb-0.5 text-xs font-medium">
                {{
                  processI18n(notification.title ?? "", paramsOf(notification))
                }}
              </div>
            </template>

            <template #description>
              <div class="text-dimmed line-clamp-2 text-xs">
                {{
                  processI18n(
                    notification.description ?? "",
                    paramsOf(notification),
                  )
                }}
              </div>
              <div class="text-muted text-3xs mt-1">
                <time
                  :datetime="notification.createdAt"
                  :title="
                    formatNotificationFullTime(notification.createdAt, locale)
                  "
                >
                  {{ formatRelativeTime(notification.createdAt, t, locale) }}
                </time>
              </div>
            </template>

            <template #meta>
              <div
                v-if="!notification.isRead"
                class="bg-primary rounded-pill size-2"
              />
            </template>
          </NotificationCard>

          <div v-if="hasMore" ref="sentinel" class="min-h-4">
            <DmsRowSkeleton
              v-if="isLoadingMore"
              class="p-4"
              well="size-10 rounded-[10px]"
              :lines="['h-2.5 w-2/5', 'h-2 w-4/5']"
              lines-class="space-y-2 pt-1"
            />
          </div>
        </div>

        <USeparator class="-mx-4 mb-2 w-[calc(100%+2rem)]" />

        <UButton
          :label="$t('notification.dropdown.view_all')"
          variant="ghost"
          color="neutral"
          block
          class="-mb-2"
          @click="goToNotifications"
        />
      </div>
    </template>
  </UPopover>
</template>
