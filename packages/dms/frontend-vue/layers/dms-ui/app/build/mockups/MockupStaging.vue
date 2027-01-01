<script setup lang="ts">
import { computed } from "vue";
import MockupStagingFile from "./MockupStagingFile.vue";
import MockupStagingList from "./MockupStagingList.vue";
import { mockupNameOfPath } from "../utils/mockupLinks";

/**
 * The staging Studio's two pages in one component, so a production build
 * registers one name for them: `/studio` lists the mockups with a version
 * drawn whole, and `/studio/<name>` draws one to read and comment on, anew for
 * another name.
 */
const route = useDmsRoute();
const name = computed(() => mockupNameOfPath(route.path));
</script>

<template>
  <MockupStagingFile v-if="name" :key="name" :name="name" />
  <MockupStagingList v-else />
</template>
