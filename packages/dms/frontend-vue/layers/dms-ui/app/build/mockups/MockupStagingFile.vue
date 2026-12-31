<script setup lang="ts">
import { useTemplateRef } from "vue";
import StudioHeader from "../components/studio/StudioHeader.vue";
import { useStagingFile } from "../composables/studio/useStagingFile";

/**
 * One mockup published for the staging, under the Studio's header: the
 * customer file of its flows, pages, versions and questions, in a frame that
 * runs its own viewer and reaches nothing of the app. It starts with what
 * every member wrote on it, and saves what the member writes as they write.
 */
const props = defineProps<{ name: string }>();

const { t } = useI18n();
const frame = useTemplateRef<HTMLIFrameElement>("frame");
const { title, html, isFailed } = useStagingFile(props.name, frame);
</script>

<template>
  <div
    class="flex h-dvh min-w-0 flex-col"
    data-dms-studio-staging-viewer
    :data-state="html ? 'ready' : isFailed ? 'failed' : 'loading'"
  >
    <StudioHeader data-dms-studio-header>
      <template #crumb>
        <span
          class="text-highlighted min-w-0 truncate px-1 text-sm font-semibold"
          aria-current="page"
        >
          {{ title ?? name }}
        </span>
      </template>
    </StudioHeader>
    <iframe
      v-if="html"
      ref="frame"
      :srcdoc="html"
      sandbox="allow-scripts"
      :title="title ?? name"
      class="min-h-0 w-full flex-1 border-0"
      data-dms-studio-staging-file
    />
    <DmsEmptyState
      v-else-if="isFailed"
      variant="error"
      :title="t('dms.mockup.staging.load_failed')"
      class="flex-1"
    />
    <div v-else class="grid flex-1 place-items-center" role="status">
      <UIcon
        name="i-lucide-loader-circle"
        class="text-dimmed size-6 animate-spin"
      />
    </div>
  </div>
</template>
