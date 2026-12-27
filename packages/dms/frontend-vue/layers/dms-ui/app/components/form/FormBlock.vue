<script setup lang="ts">
import type { FormProps } from "../../composables/form/types/props";
import DmsRecordForm from "../../build/components/form/RecordForm.vue";
import { resolveUrlVariables } from "../../build/utils/urlVariables";

const props = defineProps<FormProps>();

const route = useDmsRoute();
const openedPath = route.path;

/**
 * The record the form is about. Another one opens a new form: its values, its
 * errors and a save still in flight belong to the record they were read from.
 */
const recordUrl = computed<string | undefined>((opened) =>
  route.path === openedPath
    ? resolveUrlVariables(props.fetchUrl, {
        routeParams: props.routeParams,
        routeQuery: route.query,
      })
    : opened,
);
</script>

<template>
  <DmsRecordForm :key="recordUrl" v-bind="props" />
</template>
