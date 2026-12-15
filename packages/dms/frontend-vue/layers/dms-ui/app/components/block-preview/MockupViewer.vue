<script setup lang="ts">
import MockupWorkbench from "../../build/components/block-preview/MockupWorkbench.vue";
import { isMockupWidth, readQueryValue } from "../../build/utils/mockup";
import { mockupNameOfPath } from "../../build/utils/mockupLinks";

const route = useDmsRoute();

const name = computed(() => mockupNameOfPath(route.path));
const width = readQueryValue(route.query.width);
const tenant = readQueryValue(route.query.tenant);
</script>

<template>
  <div data-dms-docks-side-panel>
    <MockupWorkbench
      v-if="name"
      :key="name"
      :name="name"
      :initial-width="isMockupWidth(width) ? width : undefined"
      :initial-tenant="tenant"
    />
  </div>
</template>
