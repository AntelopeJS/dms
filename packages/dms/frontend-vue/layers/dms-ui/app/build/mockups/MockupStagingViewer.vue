<script setup lang="ts">
import { computed } from "vue";
import MockupStagingFile from "./MockupStagingFile.vue";
import { mockupNameOfPath } from "../utils/mockupLinks";

/** The staging Studio's page of one mockup, `/studio/<name>`: its file to read and comment on, drawn anew for another name. */
const route = useDmsRoute();
const name = computed(() => mockupNameOfPath(route.path));
</script>

<template>
  <MockupStagingFile v-if="name" :key="name" :name="name" />
</template>
