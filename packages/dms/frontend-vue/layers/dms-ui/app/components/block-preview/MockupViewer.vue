<script setup lang="ts">
import MockupIndex from "../../build/components/block-preview/MockupIndex.vue";
import MockupWorkbench from "../../build/components/block-preview/MockupWorkbench.vue";
import {
  isMockupDataMode,
  isMockupWidth,
  readQueryValue,
} from "../../build/utils/mockup";

const route = useDmsRoute();

const name = computed(() => readQueryValue(route.query.name));
const width = readQueryValue(route.query.width);
const data = readQueryValue(route.query.data);
const tenant = readQueryValue(route.query.tenant);
</script>

<template>
  <div data-dms-docks-side-panel>
    <MockupWorkbench
      v-if="name"
      :key="name"
      :name="name"
      :initial-width="isMockupWidth(width) ? width : undefined"
      :initial-data="isMockupDataMode(data) ? data : undefined"
      :initial-tenant="tenant"
    />
    <div v-else class="p-4 sm:p-6">
      <MockupIndex :base-path="route.path" />
    </div>
  </div>
</template>
