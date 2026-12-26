<script setup lang="ts">
interface ChannelShares {
  shares: Array<{ channel: string; percent: number }>;
}

defineProps<{ title: string }>();

const { data } = useApiData<ChannelShares>("/api/ai-blocks/figures/shares");
</script>

<template>
  <DmsCardPanel :title="title">
    <div class="flex flex-col gap-3 text-sm">
      <div v-for="share in data?.shares ?? []" :key="share.channel">
        <div class="flex justify-between">
          <span>{{ share.channel }}</span>
          <span class="font-data">{{ `${share.percent} %` }}</span>
        </div>
        <UProgress :model-value="share.percent" size="sm" />
      </div>
    </div>
  </DmsCardPanel>
</template>
