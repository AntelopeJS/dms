<script setup lang="ts">
import type { MockupIssue } from "../../utils/mockup";

defineProps<{
  issues: readonly MockupIssue[];
  warnings?: readonly MockupIssue[];
}>();

const { t } = useI18n();
</script>

<template>
  <section class="space-y-2" data-dms-mockup-issues>
    <h2 class="text-highlighted text-sm font-semibold">
      {{ t("dms.mockup.issues", { count: issues.length }) }}
    </h2>
    <p v-if="!issues.length" class="text-muted text-sm">
      {{ t("dms.mockup.issues_none") }}
    </p>
    <ul v-else class="space-y-2">
      <li
        v-for="(issue, index) in issues"
        :key="`${issue.path}:${index}`"
        class="text-sm"
        data-dms-mockup-issue
      >
        <code class="text-muted block text-xs break-all">
          {{ issue.path || "/" }}
        </code>
        {{ issue.message }}
      </li>
    </ul>
    <template v-if="warnings?.length">
      <h2 class="text-highlighted pt-2 text-sm font-semibold">
        {{ t("dms.mockup.warnings", { count: warnings.length }) }}
      </h2>
      <ul class="space-y-2">
        <li
          v-for="(warning, index) in warnings"
          :key="`${warning.path}:${index}`"
          class="text-sm"
          data-dms-mockup-warning
        >
          <code class="text-warning block text-xs break-all">
            {{ warning.path || "/" }}
          </code>
          {{ warning.message }}
        </li>
      </ul>
    </template>
  </section>
</template>
