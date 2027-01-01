<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  type StagingSummary,
  stagingEndpoint,
  stagingImageUrl,
} from "../customer-file/customerStaging";
import { mockupViewerPath } from "../utils/mockupLinks";

/**
 * The staging Studio's list: one card per mockup the team prepared for the
 * staging, with the picture of its first page, its version, its pages and
 * the comments the members wrote on it. A card opens the mockup to read and
 * comment on. No card creates, renames or deletes a mockup.
 */
const SKELETON_COUNT = 3;

const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();
const baseURL = useDmsRuntimeConfig().public.dms?.baseURL;

const mockups = ref<StagingSummary[]>();

onMounted(async () => {
  try {
    const answer = await $authFetch<{ mockups: StagingSummary[] }>(
      stagingEndpoint(),
    );
    mockups.value = answer.mockups;
  } catch (error) {
    mockups.value = [];
    presentError(error, { fallbackKey: "dms.mockup.staging.load_failed" });
  }
});
</script>

<template>
  <ul
    v-if="!mockups"
    class="grid grid-cols-[repeat(auto-fill,minmax(272px,1fr))] gap-4"
    aria-hidden="true"
  >
    <DmsCardPanel
      v-for="index in SKELETON_COUNT"
      :key="index"
      as="li"
      :padded="false"
      class="flex flex-col overflow-hidden"
    >
      <USkeleton class="h-43 rounded-none" />
      <div
        class="border-default border-t-thin flex flex-col gap-1.5 px-3.5 pt-3 pb-3"
      >
        <USkeleton class="h-6 w-2/3" />
        <USkeleton class="h-4.25 w-1/2" />
      </div>
    </DmsCardPanel>
  </ul>

  <DmsEmptyState
    v-else-if="!mockups.length"
    :title="t('dms.mockup.staging.empty_title')"
    :description="t('dms.mockup.staging.empty_description')"
    icon="i-lucide-layout-template"
    data-dms-studio-staging-empty
  />

  <ul
    v-else
    class="grid grid-cols-[repeat(auto-fill,minmax(272px,1fr))] gap-4"
    data-dms-studio-staging-list
  >
    <DmsCardPanel
      v-for="mockup in mockups"
      :key="mockup.name"
      as="li"
      :padded="false"
      interactive
      class="focus-within:outline-primary relative flex flex-col overflow-hidden focus-within:outline-2"
      :data-dms-studio-staging-card="mockup.name"
    >
      <div class="relative">
        <div
          class="bg-elevated/40 relative flex h-43 justify-center overflow-hidden bg-(image:--dms-dot-grid-image) bg-[length:14px_14px] pt-4"
          aria-hidden="true"
        >
          <div
            v-if="mockup.image"
            class="pointer-events-none h-fit rounded-t-md shadow-sm"
          >
            <img
              :src="stagingImageUrl(baseURL, mockup.name, mockup.image)"
              alt=""
              class="bg-default block w-60 max-w-full rounded-t-md"
              loading="lazy"
              decoding="async"
              draggable="false"
            />
          </div>
          <div v-else class="grid place-items-center self-center">
            <UIcon name="i-lucide-layout-template" class="text-dimmed size-8" />
          </div>
        </div>
        <UBadge
          v-if="mockup.comments > 0"
          color="primary"
          variant="subtle"
          size="sm"
          icon="i-lucide-message-square"
          class="pointer-events-none absolute top-2.5 right-2.5 z-10"
        >
          {{
            t(
              "dms.mockup.staging.card_comments",
              { count: mockup.comments },
              mockup.comments,
            )
          }}
        </UBadge>
      </div>
      <div
        class="border-default border-t-thin flex flex-1 flex-col gap-1.5 px-3.5 pt-3 pb-3"
      >
        <h3
          class="text-highlighted min-w-0 truncate text-sm font-semibold"
          :title="mockup.title || mockup.name"
        >
          <DmsLink
            :to="mockupViewerPath(mockup.name)"
            class="outline-none after:absolute after:inset-0"
            data-dms-studio-staging-open
          >
            {{ mockup.title || mockup.name }}
          </DmsLink>
        </h3>
        <p
          class="text-dimmed font-label flex min-w-0 gap-3 text-xs"
          data-dms-studio-staging-meta
        >
          <span v-if="mockup.version !== undefined" class="truncate">
            {{
              t("dms.mockup.staging.card_version", { number: mockup.version })
            }}
          </span>
          <span class="truncate">
            {{
              t(
                "dms.mockup.staging.card_pages",
                { count: mockup.pages },
                mockup.pages,
              )
            }}
          </span>
        </p>
      </div>
    </DmsCardPanel>
  </ul>
</template>
